/**
 * 타석 하나를 투구마다 물리로 계산한다.
 * 구종을 고르는 비중은 pitch.ts에, 의도와 조준점은 intent.ts에 있다. 플레이스타일의 원인은 style-causes.ts에 있다.
 */
import { styleMods, type PaContext, type PaResult } from '../pa'
import { CELL_CLASS, PITCH_PARAMS as P, type PitchHooks, type PitchRec } from '../pitch'
import { PITCH_INFO, repertoireOf, type PitchType } from '../repertoire'
import { armSlotOf, type ArmSlot } from '../arm-slot'
import { batterLegs } from '../body'
import type { Rng } from '../rng'
import type { Player } from '../types'
import { ALIGN, AVG_MAN, type Men } from './field'
import { DEFAULT_PARK } from './park'
import { carryOf, leagueMen, scatterOf, timingOf } from './league'
import { NEUTRAL, type Env } from '../env'
import { launchAngle, prepareThrow, throwPitch, PLATE_Y, type PitcherThrow } from './throw'
import { callStrike, cellOf, targetCell, UMPIRE, zoneDistance, zoneOf, zoneShift } from './strike-zone'
import { anchorLate, hit, knows, SWING, prepareHitter, see, swingChance } from './swing'
import { batCause, pitchCause } from './style-causes'
import { play } from './play'
import { challenge, type ChallengeRec } from './challenge'
import { aimFor, COMMAND_SHARE, goalOf, INTENT, pickIntent, pitchesAround } from './intent'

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

// 타석마다 다시 만들지 않는다: 야수 구성(fielderStats 객체)과 환경이 같으면 지난 것을 쓴다
const MEN_MEMO = new WeakMap<object, { env: Env; fielders: PaContext['fielders']; team: number; men: Men }>()
function fieldersOf(ctx: PaContext, env: Env): Men {
  const key = ctx.fielderStats
  const hit = key && MEN_MEMO.get(key)
  if (hit && hit.env === env && hit.fielders === ctx.fielders && hit.team === ctx.defenseFielding) return hit.men
  const men = leagueMen(menOf(ctx), env)
  if (key) MEN_MEMO.set(key, { env, fielders: ctx.fielders, team: ctx.defenseFielding, men })
  return men
}
// 한 경기 안에서 같은 투수의 같은 컨디션(가감·움직임·구속)이면 구종별 궤적을 다시 계산하지 않는다.
// 선수의 능력치는 경기 사이에 제자리에서 바뀌므로 담는 곳(memo)은 경기가 가진다
export type ThrowMemo = Map<Player, { key: string; prep: PitcherThrow }>
function throwsOf(pitcher: Player, delta: number, brk: number, mph: number, memo?: ThrowMemo): PitcherThrow {
  const key = delta + '|' + brk + '|' + mph, hit = memo?.get(pitcher)
  if (hit?.key === key) return hit.prep
  const prep = prepareThrow(pitcher, delta)
  for (const k of Object.values(prep.types)) { k.bx *= brk; k.bz *= brk; k.mph += mph }
  memo?.set(pitcher, { key, prep })
  return prep
}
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

/** 투구 수 배수(스타일)는 2스트라이크까지 간 타석의 파울 수로 옮긴다. 그런 타석은 원래 길어서 늘릴 때와 줄일 때의 몫이 다르다 */
const TWO_STRIKE_SHARE = { up: 0.8, down: 0.55 }

export function resolvePaPhysics(ctx: PaContext, rng: Rng, log?: PitchRec[], hooks?: PitchHooks, watch?: (s: Seen) => void): PitchPa | Stopped {
  const fouls = { foul2: 0 }
  const res = playPa(ctx, rng, fouls, log, hooks, watch)
  if ('stopped' in res || res.strikes < 2 || res.bunt) return res
  const mP = styleMods(ctx).mult('pitches')
  if (mP === 1) return res
  const want = (mP - 1) * res.pitches / (mP > 1 ? TWO_STRIKE_SHARE.up : TWO_STRIKE_SHARE.down), u = rng.next()
  const change = want > 0 ? Math.floor(want + u) : -Math.min(fouls.foul2, Math.floor(-want + u))
  if (!change) return res
  if (log?.length) {
    const last = log[log.length - 1]
    if (change > 0) log.splice(log.length - 1, 0, ...Array.from({ length: change }, () => ({ ...last, s: 2, kind: 'F' as const, res: undefined, abs: undefined })))
    else { let k = -change; for (let i = log.length - 2; i >= 0 && k > 0; i--) if (log[i].kind === 'F' && log[i].s === 2) { log.splice(i, 1); k-- } }
  }
  return { ...res, pitches: res.pitches + change }
}

type Mix = { kinds: PitchType[]; useByCol: number[][]; sitting: { bx: number; bz: number; t: number }; pop: Record<PitchType, number> }
// 궤적(prep)이 같으면 비중도 같다. 타자의 손(같은 손인지)마다 하나씩
const MIX_MEMO = new WeakMap<PitcherThrow, Map<number, Mix>>()
/** 투수의 구종 사용 비중과 타자가 노리고 기다리는 공 */
function mixOf(pitcher: Player, prep: PitcherThrow, sameHand: boolean, sink: number): Mix {
  let memo = MIX_MEMO.get(prep)
  if (!memo) MIX_MEMO.set(prep, memo = new Map())
  const key = sameHand ? sink : -sink, hit = memo.get(key)
  if (hit) return hit
  const rep = repertoireOf(pitcher), kinds = Object.keys(rep) as PitchType[]
  const arsenal = pitcher.pitchStyles?.s5 === 'arsenal'
  const raw = kinds.map(t => Math.min(1.15, rep[t]! / 70) * (t === 'four' ? P.fourBonus : 1)), fam = { fastball: 0, breaking: 0, offspeed: 0 }, top = { fastball: 0, breaking: 0, offspeed: 0 }
  kinds.forEach((t, i) => { const f = PITCH_INFO[t].family; fam[f] += raw[i]; top[f] = Math.max(top[f], Math.min(1.15, rep[t]! / 70)) })
  const useByCol = [0, 1, 2].map(col => kinds.map((t, i) => { const f = PITCH_INFO[t].family; const w = P.use[f][col] * (f === 'fastball' ? 1 : sameHand ? P.sameHand[f] : P.oppHand[f]) * top[f] * raw[i] / fam[f]; return (arsenal ? Math.sqrt(w) : w) * (SINKERS.has(t) ? sink : 1) }))
  // 타자가 노리고 기다리는 공: 이 투수의 속구(보통 카운트 비중). 구종을 못 알아보면 이 공으로 본다
  const fast = kinds.some(t => PITCH_INFO[t].family === 'fastball'), base = useByCol[0].map((w, i) => (!fast || PITCH_INFO[kinds[i]].family === 'fastball' ? w : 0))
  const sitting = { bx: 0, bz: 0, t: 0 }, total = base.reduce((a, x) => a + x, 0)
  let angle = 0
  kinds.forEach((t, i) => { const k = prep.types[t]!, w = base[i] / total; if (!w) return; sitting.bx += w * k.bx; sitting.bz += w * k.bz; sitting.t += w * flightTime(prep, k.mph); angle += w * launchAngle(prep, t) })
  const pop = Object.fromEntries(kinds.map(t => [t, launchAngle(prep, t) - angle])) as Record<PitchType, number>
  const mix = { kinds, useByCol, sitting, pop }
  memo.set(key, mix)
  return mix
}

function playPa(ctx: PaContext, rng: Rng, fouls: { foul2: number }, log?: PitchRec[], hooks?: PitchHooks, watch?: (s: Seen) => void): PitchPa | Stopped {
  const { batterDelta, pitcherDelta } = styleMods({ ...ctx, clutch: false })
  const pitcher = ctx.pitcher, batter = ctx.batter
  const left = batter.bats === 'L' || (batter.bats === 'S' && pitcher.throws !== 'L')
  const cause = pitchCause(pitcher, ctx.clutch), prep = throwsOf(pitcher, pitcherDelta, cause.break, cause.mph, ctx.throwMemo)
  const hitter = prepareHitter(batter, left, batterDelta, batCause(batter, pitcher, ctx.guessTarget, ctx.clutch))
  const env = ctx.env ?? NEUTRAL
  hitter.timing *= cause.tempo * timingOf(env)
  const zone = zoneOf(batter.heightCm, ctx.zoneRule), scatter = scatterOf(env), league = leagueBall(armSlotOf(pitcher), pitcher.throws)
  const park = ctx.park ?? DEFAULT_PARK, men = fieldersOf(ctx, env), carry = carryOf(env), legs = batterLegs(batter, pitcher), catcher = men.C?.fielding ?? ctx.defenseFielding
  const level = UMPIRE.sd[!ctx.level || ctx.level === 'MLB' ? 'mlb' : ctx.level === 'AAA' ? 'aaa' : ctx.level === 'AA' ? 'aa' : 'low']
  const { kinds, useByCol, sitting, pop } = mixOf(pitcher, prep, left === (pitcher.throws === 'L'), cause.sink)
  // 투수의 타구 성향: 뜬공형은 높게, 땅볼형은 낮게 노린다
  const lift = 20 * (pitcher.dist.FB - pitcher.dist.GB + 0.16)

  let b = 0, s = 0, n = 0
  const end = (outcome: PaResult['outcome'], extra?: Partial<PaResult>): PitchPa => ({ outcome, bbType: null, quality: null, pitches: n, balls: b, strikes: s, ...extra })
  for (;;) {
    if (hooks?.before?.(b, s, n + 1) === 'stop') return { stopped: true, pitches: n }
    n++
    // 구종과 목표
    const sit = ctx.sit?.(), goal = goalOf(sit)   // 도루로 주자가 바뀌므로 공마다 읽는다
    const wt = useByCol[s === 2 ? 2 : b > s ? 1 : 0].map((w, i) => w * (goal === 'ground' && SINKERS.has(kinds[i]) ? INTENT.groundSink : goal === 'strikeout' && kinds[i] === 'four' ? INTENT.popFour : 1))
    let pick = rng.next() * wt.reduce((a, x) => a + x, 0), ti = 0
    while (ti < kinds.length - 1 && pick >= wt[ti]) { pick -= wt[ti]; ti++ }
    const type = kinds[ti]
    const intent = pickIntent(b, s, pitchesAround(batter, sit), goal, cause, rng)
    const aim = aimFor(intent, { type, throws: pitcher.throws, left, zone, goal, cause }, rng), target = targetCell(aim.x, aim.z, zone)
    // 공
    const th = throwPitch(prep, type, { x: aim.x, z: Math.max(Math.min(aim.z, zone.bottom), aim.z - cause.low) + lift }, rng, COMMAND_SHARE[aim.intent], scatter)
    const cell = cellOf(th.x, th.z, zone), cls = CELL_CLASS[cell], d = zoneDistance(th.x, th.z, zone)
    const actual = prep.types[type]!, lg = league[type], r = knows(hitter, pop[type], cause.hide)
    const faster = (lg.t - flightTime(prep, actual.mph)) * 1000
    const dull = actual.sharp < 1 ? SWING.dull : 0, ex = lg.bx + dull * (actual.bx - lg.bx), ez = lg.bz + dull * (actual.bz - lg.bz)
    const seen = see(th, actual, { bx: r * ex + (1 - r) * sitting.bx, bz: r * ez + (1 - r) * sitting.bz, // 빠르기는 이 투수의 공에 맞춰 두되, 구종을 헷갈린 몫과 리그보다 빠른 몫만큼 어긋난다
      t: th.t + (1 - r) * (sitting.t - flightTime(prep, actual.mph)) + anchorLate(faster) / 1000 })
    seen.faster = faster
    seen.sharp = actual.sharp
    // 타자
    let count = 1
    if (b === 3 && s < 2) count = 0.55; else if (b === 0 && s === 0) count = 0.8 * hitter.cause.first; if (s === 2) count *= 1.25; if (hooks?.hitAndRun) count *= 1.2
    let kind: PitchRec['kind'], contact: Seen['contact'] = null, foul = false, swung = false
    let reviewed: ChallengeRec | null = null
    const note: { late?: number } = {}
    const record = (res?: PaResult['outcome']) => {
      log?.push({ b, s, target, cell, mph: th.mph, type, kind, ...(res && { res }), ...(reviewed && { abs: reviewed }), x: Math.round(th.x), z: Math.round(th.z), d: Math.round(d * 10) / 10, ...(note.late !== undefined && { late: Math.round(note.late) }) })
      watch?.({ th, zoneD: d, swung, contact, foul })
    }
    if (hooks?.bunt && rng.next() < P.buntSwing[cls]) {
      const v = rng.next()
      if (v < P.buntMiss) kind = 'S'
      else if (v < P.buntMiss + P.buntFoul) kind = s === 2 ? 'S' : 'F'
      else { kind = 'X'; record(); return end('OUT', { bunt: true } as Partial<PaResult>) as PitchPa }
    } else if (rng.next() < swingChance(hitter, seen, th, zone, count, s === 2 ? 5 : 0, rng)) {
      swung = true
      const c = hit(hitter, seen, th, zone, s === 2, rng, note)
      if (!c) kind = 'S'
      else {
        contact = c
        const res = play(c.ev, c.la, left ? 45 + c.pull : 45 - c.pull, ctx.weather, park, men, batter.bat.speed, legs, rng, carry)
        if (!res) { kind = 'F'; foul = true }
        else {
          kind = 'X'; record(res.outcome)
          const dir = c.pull > 15 ? 'pull' : c.pull < -15 ? 'oppo' : 'center'
          return end(res.outcome, { bbType: res.bbType, quality: res.quality, zone: res.zone, dir, ball: res.ball })
        }
      }
    } else if ((left ? th.x : -th.x) > 62 && th.z > 20 && th.z < 190 && rng.next() < 0.4) kind = 'H'   // 타자 몸 쪽으로 크게 빠진 공(절반은 피한다)
    else kind = callStrike(d, zoneShift(b, s, prep.command, catcher, ctx.umpDay ?? 0), level, rng) ? 'C' : 'B'
    if (ctx.abs && (kind === 'C' || kind === 'B')) {   // 챌린지는 볼카운트가 넘어가기 전에
      reviewed = challenge(ctx.abs, kind, d, b, s, { eye: batter.bat.eye + batterDelta, catcher }, rng)
      if (reviewed?.success) kind = kind === 'C' ? 'B' : 'C'
    }
    if (ctx.frame && kind === 'C' && d > 0) { ctx.frame.n++; ctx.frame.cm += d }
    record()
    if (hooks?.after?.(cell, kind, th) === 'stop') return { stopped: true, pitches: n }

    if (kind === 'B') { if (++b === 4) return end('BB') }
    else if (kind === 'H') return end('HBP')
    else if (kind === 'C' || kind === 'S') { if (++s === 3) return end('K') }
    else if (s < 2) s++
    else if (kind === 'F') fouls.foul2++
    if (n >= 40) {   // 파울이 끝없이 이어지는 일을 막는다: 약한 땅볼로 끝낸다
      const res = play(70, -10, 45, ctx.weather, park, men, batter.bat.speed, legs, rng, carry)!
      return end(res.outcome, { bbType: res.bbType, quality: res.quality, zone: res.zone, dir: 'center', ball: res.ball })
    }
  }
}
