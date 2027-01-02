/**
 * 새 투타 물리의 타석(3단계). resolvePaPitches와 같은 자리에서 같은 모양으로 돌려준다(6단계에서 바꿔 끼운다).
 * 구종과 목표를 고르는 방식은 지금 pitch.ts와 같다. 플레이스타일의 원인은 style-causes.ts에 있다.
 */
import { styleMods, type PaContext, type PaResult } from '../pa'
import { CELL_CLASS, CELLS, PITCH_PARAMS as P, type PitchHooks, type PitchRec } from '../pitch'
import { PITCH_INFO, repertoireOf, type PitchType } from '../repertoire'
import { armSlotOf, type ArmSlot } from '../arm-slot'
import { batterLegs } from '../body'
import { clamp } from '../../util'
import type { Rng } from '../rng'
import type { Player } from '../types'
import { ALIGN, AVG_MAN, type Men } from './field'
import { DEFAULT_PARK } from './park'
import { prepareThrow, throwPitch, PLATE_Y, type PitcherThrow } from './throw'
import { aimOf, callStrike, cellOf, UMPIRE, zoneDistance, zoneOf, zoneShift } from './strike-zone'
import { anchorLate, hit, prepareHitter, see, swingChance, SWING } from './swing'
import { batCause, pitchCause } from './style-causes'
import { play } from './play'
import { challenge, type ChallengeRec } from './challenge'

/** 리그 평균 투수(키 188, 능력치 50, 숙련도 70)의 같은 폼·같은 손 공: 타자가 그 구종을 알아봤을 때 떠올리는 궤적 */
const LEAGUE_MEMO = new Map<string, Record<PitchType, { bx: number; bz: number; t: number }>>()
function leagueBall(slot: ArmSlot, throws: 'L' | 'R') {
  let m = LEAGUE_MEMO.get(slot + throws)
  if (!m) {
    const rating = { velocity: 50, stuff: 50, movement: 50, control: 50, command: 50, stamina: 50 }
    const p = prepareThrow({ id: 'league', heightCm: 188, throws, armSlot: slot, pitch: rating, repertoire: Object.fromEntries(Object.keys(PITCH_INFO).map(t => [t, 70])) } as unknown as Player)
    m = {} as Record<PitchType, { bx: number; bz: number; t: number }>
    for (const t of Object.keys(PITCH_INFO) as PitchType[]) m[t] = { bx: p.types[t]!.bx, bz: p.types[t]!.bz, t: flightTime(p, p.types[t]!.mph) }
    LEAGUE_MEMO.set(slot + throws, m)
  }
  return m
}
/** 땅볼을 끌어내는 구종 */
const SINKERS = new Set<PitchType>(['two', 'curve', 'splitter', 'fork'])
const flightTime = (p: PitcherThrow, mph: number): number => { const v = mph * 0.44704, a = 0.0061 * v * v; return (v - Math.sqrt(v * v - 2 * a * (p.y - PLATE_Y))) / a }

const menOf = (ctx: PaContext): Men => {
  const men: Men = {}
  for (const pos of [...Object.keys(ALIGN), 'C'] as (keyof Men)[]) {
    const s = ctx.fielderStats?.[pos]
    men[pos] = { ...AVG_MAN, ...s, fielding: ctx.fielders?.[pos] ?? ctx.defenseFielding }
  }
  return men
}

type PitchPa = PaResult & { balls: number; strikes: number; bunt?: true }
type Stopped = { stopped: true; pitches: number }
export type Seen = { th: { x: number; z: number; mph: number }; zoneD: number; swung: boolean; contact: { ev: number; la: number } | null; foul: boolean }

export function resolvePaPhysics(ctx: PaContext, rng: Rng, log?: PitchRec[], hooks?: PitchHooks, watch?: (s: Seen) => void): PitchPa | Stopped {
  const { batterDelta, pitcherDelta } = styleMods({ ...ctx, clutch: false })
  const pitcher = ctx.pitcher, batter = ctx.batter
  const left = batter.bats === 'L' || (batter.bats === 'S' && pitcher.throws !== 'L')
  const prep = prepareThrow(pitcher, pitcherDelta), cause = pitchCause(pitcher, ctx.clutch)
  for (const k of Object.values(prep.types)) { k.bx *= cause.break; k.bz *= cause.break; k.mph += cause.mph }
  const hitter = prepareHitter(batter, left, batterDelta, batCause(batter, pitcher, ctx.guessTarget, ctx.clutch))
  hitter.timing *= cause.tempo
  const zone = zoneOf(batter.heightCm), league = leagueBall(armSlotOf(pitcher), pitcher.throws)
  const park = ctx.park ?? DEFAULT_PARK, men = menOf(ctx), legs = batterLegs(batter, pitcher), catcher = men.C?.fielding ?? ctx.defenseFielding
  const level = UMPIRE.sd.mlb
  // 투수의 구종 사용 비중(지금 엔진과 같은 규칙)
  const rep = repertoireOf(pitcher), kinds = Object.keys(rep) as PitchType[], sameHand = left === (pitcher.throws === 'L')
  const arsenal = pitcher.pitchStyles?.s5 === 'arsenal'
  const raw = kinds.map(t => Math.min(1.15, rep[t]! / 70) * (t === 'four' ? P.fourBonus : 1)), fam = { fastball: 0, breaking: 0, offspeed: 0 }, top = { fastball: 0, breaking: 0, offspeed: 0 }
  kinds.forEach((t, i) => { const f = PITCH_INFO[t].family; fam[f] += raw[i]; top[f] = Math.max(top[f], Math.min(1.15, rep[t]! / 70)) })
  const useByCol = [0, 1, 2].map(col => kinds.map((t, i) => { const f = PITCH_INFO[t].family; const w = P.use[f][col] * (f === 'fastball' ? 1 : sameHand ? P.sameHand[f] : P.oppHand[f]) * top[f] * raw[i] / fam[f]; return (arsenal ? Math.sqrt(w) : w) * (SINKERS.has(t) ? cause.sink : 1) }))
  // 타자가 구종을 모를 때 떠올리는 공: 이 투수의 평균(보통 카운트 비중)
  const usual = { bx: 0, bz: 0, t: 0 }, total = useByCol[0].reduce((a, x) => a + x, 0)
  kinds.forEach((t, i) => { const k = prep.types[t]!, w = useByCol[0][i] / total; usual.bx += w * k.bx; usual.bz += w * k.bz; usual.t += w * flightTime(prep, k.mph) })
  // 투수의 타구 성향: 뜬공형은 높게, 땅볼형은 낮게 노린다
  const lift = 20 * (pitcher.dist.FB - pitcher.dist.GB + 0.16)

  let b = 0, s = 0, n = 0
  const end = (outcome: PaResult['outcome'], extra?: Partial<PaResult>): PitchPa => ({ outcome, bbType: null, quality: null, pitches: n, balls: b, strikes: s, ...extra })
  for (;;) {
    if (hooks?.before?.(b, s, n + 1) === 'stop') return { stopped: true, pitches: n }
    n++
    // 구종과 목표
    const wt = useByCol[s === 2 ? 2 : b > s ? 1 : 0]
    let pick = rng.next() * wt.reduce((a, x) => a + x, 0), ti = 0
    while (ti < kinds.length - 1 && pick >= wt[ti]) { pick -= wt[ti]; ti++ }
    const type = kinds[ti], row = P.types[type].row
    const z = clamp((P.zone0 + cause.zone + P.zoneBehind * b - P.zoneAhead * s) * P.types[type].zone, 0.25, 0.92)
    const heart = z * clamp(P.heart0 + cause.heart + P.heartBehind * b, 0.1, 0.7), outZ = 1 - z, waste = outZ * clamp(P.waste0 + P.wasteAhead * s, 0.05, 0.6)
    const u = rng.next()
    const list = CELLS[u < heart ? 'heart' : u < z ? 'edge' : u < z + (outZ - waste) ? 'ring' : 'waste']
    let target = list.length === 1 ? list[0] : list[Math.floor(rng.next() * list.length)]
    if (row && rng.next() < Math.abs(row)) { const r = Math.floor(target / 5) + (row > 0 ? 1 : -1); if (r >= 0 && r <= 4) target = r * 5 + target % 5 }
    // 공
    const aim = aimOf(target, zone), th = throwPitch(prep, type, { x: aim.x, z: aim.z + lift - cause.low }, rng)
    const cell = cellOf(th.x, th.z, zone), cls = CELL_CLASS[cell], d = zoneDistance(th.x, th.z, zone)
    const actual = prep.types[type]!, lg = league[type], r = SWING.recognized - cause.hide
    const faster = (lg.t - flightTime(prep, actual.mph)) * 1000
    const seen = see(th, actual, { bx: r * lg.bx + (1 - r) * usual.bx, bz: r * lg.bz + (1 - r) * usual.bz, // 빠르기는 이 투수의 공에 맞춰 두되, 구종을 헷갈린 몫과 리그보다 빠른 몫만큼 어긋난다
      t: th.t + (1 - r) * (usual.t - flightTime(prep, actual.mph)) + anchorLate(faster) / 1000 })
    seen.faster = faster
    // 타자
    let count = 1
    if (b === 3 && s < 2) count = 0.55; else if (b === 0 && s === 0) count = 0.8 * hitter.cause.first; if (s === 2) count *= 1.25; if (hooks?.hitAndRun) count *= 1.2
    let kind: PitchRec['kind'], contact: Seen['contact'] = null, foul = false, swung = false
    let reviewed: ChallengeRec | null = null
    const record = (res?: PaResult['outcome']) => {
      log?.push({ b, s, target, cell, mph: th.mph, type, kind, ...(res && { res }), ...(reviewed && { abs: reviewed }) })
      watch?.({ th, zoneD: d, swung, contact, foul })
    }
    if (hooks?.bunt && rng.next() < P.buntSwing[cls]) {
      const v = rng.next()
      if (v < P.buntMiss) kind = 'S'
      else if (v < P.buntMiss + P.buntFoul) kind = s === 2 ? 'S' : 'F'
      else { kind = 'X'; record(); return end('OUT', { bunt: true } as Partial<PaResult>) as PitchPa }
    } else if (rng.next() < swingChance(hitter, seen, th, zone, count, s === 2 ? 5 : 0, rng)) {
      swung = true
      const c = hit(hitter, seen, th, zone, s === 2, rng)
      if (!c) kind = 'S'
      else {
        contact = c
        const res = play(c.ev, c.la, left ? 45 + c.pull : 45 - c.pull, ctx.weather, park, men, batter.bat.speed, legs, rng)
        if (!res) { kind = 'F'; foul = true }
        else {
          kind = 'X'; record(res.outcome)
          const dir = c.pull > 15 ? 'pull' : c.pull < -15 ? 'oppo' : 'center'
          return end(res.outcome, { bbType: res.bbType, quality: res.quality, zone: res.zone, dir, ball: res.ball })
        }
      }
    } else if ((left ? th.x : -th.x) > 62 && th.z > 20 && th.z < 190 && rng.next() < 0.5) kind = 'H'   // 타자 몸 쪽으로 크게 빠진 공(절반은 피한다)
    else kind = callStrike(d, zoneShift(b, s, prep.command, catcher, 0), level, rng) ? 'C' : 'B'
    if (ctx.abs && (kind === 'C' || kind === 'B')) {   // 챌린지는 볼카운트가 넘어가기 전에
      reviewed = challenge(ctx.abs, kind, d, b, s, { eye: batter.bat.eye + batterDelta, catcher }, rng)
      if (reviewed?.success) kind = kind === 'C' ? 'B' : 'C'
    }
    record()
    if (hooks?.after?.(cell, kind) === 'stop') return { stopped: true, pitches: n }

    if (kind === 'B') { if (++b === 4) return end('BB') }
    else if (kind === 'H') return end('HBP')
    else if (kind === 'C' || kind === 'S') { if (++s === 3) return end('K') }
    else if (s < 2) s++
    if (n >= 40) {   // 파울이 끝없이 이어지는 일을 막는다: 약한 땅볼로 끝낸다
      const res = play(70, -10, 45, ctx.weather, park, men, batter.bat.speed, legs, rng)!
      return end(res.outcome, { bbType: res.bbType, quality: res.quality, zone: res.zone, dir: 'center', ball: res.ball })
    }
  }
}
