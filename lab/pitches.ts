import { ARM_KO, ARM_SLOTS, armSlotOf } from '../src/sim/arm-slot'
import { resolvePaPitches, CELL_CLASS, SWING_BY_CLASS, type PitchRec } from '../src/sim/pitch'
import { PITCH_INFO, PITCH_TYPES } from '../src/sim/repertoire'
import { createRng, type Rng } from '../src/sim/rng'
import { BREAK, PLATE_Y, prepareThrow, throwPitch, type PitcherThrow, type Throw } from '../src/sim/physics/throw'
import { aimOf, callStrike, cellOf, umpireDay, UMPIRE, zoneDistance, zoneOf, zoneShift, type Zone } from '../src/sim/physics/strike-zone'
import type { Player } from '../src/sim/types'
import { indoor, makeSide } from '../tests/support/sim'
import { num, table, type Opts } from './stats'

// 새 투구·판정 물리(아직 경기에는 안 쓴다)의 결과를 본다. 목표 칸·구종·볼카운트는 지금 엔진에서 빌려 온다.
// 타격은 3단계 전이라, 지켜본 공(심판이 판정한 공)은 지금의 칸별 스윙 확률로만 가른다.

type Plan = { b: number; s: number; target: number; type: PitchRec['type']; pitcher: Player; batter: Player }

function plans(seed: number, n: number): Plan[] {
  const rng = createRng(seed), sides = Array.from({ length: 8 }, (_, i) => makeSide(rng, `t${i}`, { mean: 50 }))
  const pitchers = sides.flatMap(s => [s.startingPitcher, ...s.bullpen]), batters = sides.flatMap(s => s.lineup.map(l => l.player)), out: Plan[] = []
  for (let i = 0; out.length < n; i++) {
    const pitcher = pitchers[i % pitchers.length], batter = batters[(i * 7) % batters.length], log: PitchRec[] = []
    resolvePaPitches({ batter, pitcher, defenseFielding: 50, weather: indoor, clutch: false, timesFaced: 1, guessTarget: null, postseason: false }, rng, log)
    for (const x of log) out.push({ b: x.b, s: x.s, target: x.target, type: x.type, pitcher, batter })
  }
  return out.slice(0, n)
}

type Seen = Plan & { th: Throw; prep: PitcherThrow; zone: Zone; d: number; cell: number; take: boolean; call: boolean }
type Opt = { level?: keyof typeof UMPIRE.sd; fielding?: number; batterCm?: number; pitcherCm?: number }
function run(list: Plan[], o: Opt = {}): Seen[] {
  const rng: Rng = createRng(77), preps = new Map<string, PitcherThrow>()
  return list.map((p, i) => {
    let prep = preps.get(p.pitcher.id)
    if (!prep) preps.set(p.pitcher.id, prep = prepareThrow(o.pitcherCm ? { ...p.pitcher, heightCm: o.pitcherCm } : p.pitcher))
    const zone = zoneOf(o.batterCm ?? p.batter.heightCm)
    const th = throwPitch(prep, p.type, aimOf(p.target, zone), rng), d = zoneDistance(th.x, th.z, zone), cell = cellOf(th.x, th.z, zone)
    const take = rng.next() >= SWING_BY_CLASS[CELL_CLASS[cell]]
    const shift = zoneShift(p.b, p.s, prep.command, o.fielding ?? 50, umpireDay(Math.floor(i / 290)))
    const call = callStrike(d, shift, UMPIRE.sd[o.level ?? 'mlb'], rng)
    return { ...p, th, prep, zone, d, cell, take, call }
  })
}

const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / (xs.length || 1)
const pct = (xs: Seen[], f: (x: Seen) => boolean) => `${(100 * xs.filter(f).length / (xs.length || 1)).toFixed(1)}%`
const taken = (xs: Seen[]) => xs.filter(x => x.take)
const accuracy = (xs: Seen[]) => pct(taken(xs), x => x.call === x.d <= 0)
const strikeRate = (xs: Seen[]) => pct(taken(xs), x => x.call)
/** 판정 면에 들어올 때의 내려오는 각(도) */
const vaa = (x: Seen) => (Math.atan2(-(x.th.v[2] + x.th.a[2] * x.th.t), -(x.th.v[1] + x.th.a[1] * x.th.t)) * 180) / Math.PI

export async function runPitches(o: Opts): Promise<void> {
  const list = plans(num(o, 'seed', 1), num(o, 'pitches', 200000)), all = run(list)

  console.log('구종별(우투 기준 부호: 팔 쪽 +). 움직임은 회전 때문에 생긴 몫, cm')
  console.log(table([['구종', '폼', '구속', '좌우', '상하', '도착 시간(초)', '진입각'], ...PITCH_TYPES.flatMap(t => ARM_SLOTS.flatMap(slot => {
    const r = all.filter(x => x.type === t && armSlotOf(x.pitcher) === slot)
    if (r.length < 200) return []
    const side = avg(r.map(x => (x.pitcher.throws === 'L' ? 1 : -1) * x.prep.types[t]!.bx * 100))
    return [[PITCH_INFO[t].nameKo, ARM_KO[slot], avg(r.map(x => x.th.mph)).toFixed(1), side.toFixed(0), avg(r.map(x => x.prep.types[t]!.bz * 100)).toFixed(0), avg(r.map(x => x.th.t)).toFixed(3), `${avg(r.map(vaa)).toFixed(1)}°`]]
  }))]))
  console.log(`\n(기준 회전 움직임 인치 예: 포심 ${BREAK.four.join('/')}, 커브 ${BREAK.curve.join('/')} · 판정 면 y=${PLATE_Y}m)`)

  console.log('\n능력치별 상하 움직임(cm, 스리쿼터, 숙련도 70, 구위·무브먼트를 함께)')
  const ratings = [30, 50, 70].map(r => { const p = list[0].pitcher; return prepareThrow({ ...p, armSlot: 'three', pitch: { ...p.pitch!, stuff: r, movement: r }, repertoire: Object.fromEntries(PITCH_TYPES.map(t => [t, 70])) }) })
  console.log(table([['구종', '30', '50', '70'], ...PITCH_TYPES.map(t => [PITCH_INFO[t].nameKo, ...ratings.map(p => (p.types[t]!.bz * 100).toFixed(0))])]))

  console.log('\n폼별 릴리스(키 188cm 투수 한 명)')
  console.log(table([['폼', '높이(m)', '좌우(m)', '익스텐션(m)'], ...ARM_SLOTS.map(slot => {
    const r = prepareThrow({ ...list[0].pitcher, armSlot: slot, heightCm: 188 })
    return [ARM_KO[slot], r.z.toFixed(2), Math.abs(r.x).toFixed(2), (18.44 - r.y).toFixed(2)]
  })]))

  const miss = avg(all.map(x => { const a = aimOf(x.target, x.zone); return Math.hypot(x.th.x - a.x, x.th.z - a.z) }))
  console.log(`\n존(걸친 공 포함) 안 ${pct(all, x => x.d <= 0)} · 5×5 밖 ${pct(all, x => x.cell === 25)} · 목표에서 평균 ${miss.toFixed(1)}cm`)

  console.log(`모든 공을 한가운데로 노려도 존 안 ${pct(run(list.map(p => ({ ...p, target: 12 }))), x => x.d <= 0)}`)

  console.log('\n지켜본 공의 스트라이크 판정(MLB)')
  console.log(table([['존 테두리까지(cm)', '공 수', '스트라이크'], ...([[-99, -6], [-6, -3], [-3, -1], [-1, 1], [1, 3], [3, 6], [6, 99]] as const).map(([lo, hi]) => {
    const r = taken(all).filter(x => x.d > lo && x.d <= hi)
    return [`${lo === -99 ? '' : lo}~${hi === 99 ? '' : hi}`, String(r.length), pct(r, x => x.call)]
  })]))
  console.log('음수는 존 안.')

  console.log('\n심판 정확도(지켜본 공)')
  console.log(table([['레벨', '정확도'], ['MLB', accuracy(all)], ['AAA', accuracy(run(list, { level: 'aaa' }))], ['AA', accuracy(run(list, { level: 'aa' }))], ['그 아래', accuracy(run(list, { level: 'low' }))]]))

  console.log('\n프레이밍: 포수 수비력에 따른 지켜본 공의 스트라이크 비율')
  console.log(table([['수비력', '전체', '경계 ±3cm'], ...[20, 35, 50, 65, 80].map(f => { const r = run(list, { fielding: f }); return [String(f), strikeRate(r), strikeRate(r.filter(x => Math.abs(x.d) <= 3))] })]))

  console.log('\n타자 키(같은 투수·같은 공)')
  console.log(table([['키', '존 높이(cm)', '존 안', '지켜본 스트라이크'], ...[170, 185, 200].map(h => { const r = run(list, { batterCm: h }), z = zoneOf(h); return [`${h}`, `${z.bottom.toFixed(0)}~${z.top.toFixed(0)}`, pct(r, x => x.d <= 0), strikeRate(r)] })]))

  console.log('\n투수 키(같은 능력치)')
  console.log(table([['키', '릴리스 높이(m)', '익스텐션(m)', '포심 도착(초)', '포심 진입각'], ...[175, 188, 200].map(h => {
    const r = run(list, { pitcherCm: h }).filter(x => x.type === 'four')
    return [`${h}`, avg(r.map(x => x.prep.z)).toFixed(2), avg(r.map(x => 18.44 - x.prep.y)).toFixed(2), avg(r.map(x => x.th.t)).toFixed(4), `${avg(r.map(vaa)).toFixed(2)}°`]
  })]))

  const rng = createRng(5), prep = all[0].prep, t = all[0].type, zone = all[0].zone, n = 2_000_000
  let hits = 0
  const t0 = performance.now()
  for (let i = 0; i < n; i++) { const th = throwPitch(prep, t, aimOf(i % 25, zone), rng); if (callStrike(zoneDistance(th.x, th.z, zone), 0, 3, rng)) hits++ }
  console.log(`\n속도: 공 하나 ${(((performance.now() - t0) * 1e6) / n).toFixed(0)}ns (궤적+판정, 스트라이크 ${(100 * hits / n).toFixed(0)}%)`)
}
