import { ARM_KO, ARM_SLOTS, armSlotOf } from '../src/sim/arm-slot'
import { resolvePaPhysics } from '../src/sim/physics/plate'
import { CELL_CLASS, type PitchRec } from '../src/sim/pitch'
import { PITCH_INFO, PITCH_TYPES } from '../src/sim/repertoire'
import { createRng, type Rng } from '../src/sim/rng'
import { BREAK, PLATE_Y, prepareThrow, throwPitch, type PitcherThrow, type Throw } from '../src/sim/physics/throw'
import { BALL_R, callStrike, cellOf, umpireDay, UMPIRE, zoneDistance, zoneOf, zoneShift, type Zone } from '../src/sim/physics/strike-zone'
import type { Player } from '../src/sim/types'
import { aimFor, COMMAND_SHARE, goalOf, pickIntent, type Aim, type Goal, type Situation } from '../src/sim/physics/intent'
import { pitchCause } from '../src/sim/physics/style-causes'
import { indoor, makeSide } from '../tests/support/sim'
import { num, table, type Opts } from './stats'

// 새 투구·판정 물리(아직 경기에는 안 쓴다)의 결과를 본다. 구종·볼카운트는 지금 엔진에서 빌려 오고, 의도와 조준점은 새 방식이다.
// 타격은 3단계 전이라, 지켜본 공(심판이 판정한 공)은 지금의 칸별 스윙 확률로만 가른다.

/** 지켜본 공을 가르는 칸별 스윙 확률 */
const SWING_BY_CLASS = { heart: 0.70, edge: 0.62, ring: 0.32, waste: 0.07, off: 0.01 }

type Plan = { b: number; s: number; type: PitchRec['type']; pitcher: Player; batter: Player }

function plans(seed: number, n: number): Plan[] {
  const rng = createRng(seed), sides = Array.from({ length: 8 }, (_, i) => makeSide(rng, `t${i}`, { mean: 50 }))
  const pitchers = sides.flatMap(s => [s.startingPitcher, ...s.bullpen]), batters = sides.flatMap(s => s.lineup.map(l => l.player)), out: Plan[] = []
  for (let i = 0; out.length < n; i++) {
    const pitcher = pitchers[i % pitchers.length], batter = batters[(i * 7) % batters.length], log: PitchRec[] = []
    resolvePaPhysics({ batter, pitcher, defenseFielding: 50, weather: indoor, clutch: false, timesFaced: 1, guessTarget: null, postseason: false }, rng, log)
    for (const x of log) out.push({ b: x.b, s: x.s, type: x.type, pitcher, batter })
  }
  return out.slice(0, n)
}

type Seen = Plan & { aim: Aim; th: Throw; prep: PitcherThrow; zone: Zone; d: number; cell: number; take: boolean; call: boolean }
type Opt = { level?: keyof typeof UMPIRE.sd; fielding?: number; batterCm?: number; pitcherCm?: number; sit?: Situation; control?: number; command?: number; center?: boolean }
function run(list: Plan[], o: Opt = {}): Seen[] {
  const rng: Rng = createRng(77), preps = new Map<string, PitcherThrow>()
  return list.map((p, i) => {
    let prep = preps.get(p.pitcher.id)
    if (!prep) {
      const pit = p.pitcher.pitch!
      preps.set(p.pitcher.id, prep = prepareThrow({ ...p.pitcher, heightCm: o.pitcherCm ?? p.pitcher.heightCm, pitch: { ...pit, control: o.control ?? pit.control, command: o.command ?? pit.command } }))
    }
    const zone = zoneOf(o.batterCm ?? p.batter.heightCm)
    const cause = pitchCause(p.pitcher), goal: Goal | undefined = goalOf(o.sit), left = p.batter.bats === 'L' || (p.batter.bats === 'S' && p.pitcher.throws !== 'L')
    const planned = aimFor(pickIntent(p.b, p.s, false, goal, cause, rng), { type: p.type, throws: p.pitcher.throws, left, zone, goal, cause }, rng)
    const aim = o.center ? { x: 0, z: (zone.top + zone.bottom) / 2, intent: planned.intent } : planned
    const lift = 20 * (p.pitcher.dist.FB - p.pitcher.dist.GB + 0.16) - cause.low
    const th = throwPitch(prep, p.type, { x: aim.x, z: aim.z + (o.center ? 0 : lift) }, rng, COMMAND_SHARE[aim.intent]), d = zoneDistance(th.x, th.z, zone), cell = cellOf(th.x, th.z, zone)
    const take = rng.next() >= SWING_BY_CLASS[CELL_CLASS[cell]]
    const shift = zoneShift(p.b, p.s, prep.command, o.fielding ?? 50, umpireDay(Math.floor(i / 290)))
    const call = callStrike(d, shift, UMPIRE.sd[o.level ?? 'mlb'], rng)
    return { ...p, aim, th, prep, zone, d, cell, take, call }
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

  const miss = avg(all.map(x => Math.hypot(x.th.x - x.aim.x, x.th.z - x.aim.z)))
  console.log(`\n존(걸친 공 포함) 안 ${pct(all, x => x.d <= 0)} · 5×5 밖 ${pct(all, x => x.cell === 25)} · 목표에서 평균 ${miss.toFixed(1)}cm`)

  console.log(`모든 공을 한가운데로 노려도 존 안 ${pct(run(list, { center: true }), x => x.d <= 0)}`)

  // Savant의 구역: 존 크기에 대한 거리 비(가운데 67% 안, 테두리 133% 안, 유인 200% 안, 그 밖). 경계 정의는 확인하지 못한 값
  const region = (x: Seen) => { const m = Math.max(Math.abs(x.th.x) / (x.zone.halfW + BALL_R), Math.abs(x.th.z - (x.zone.top + x.zone.bottom) / 2) / ((x.zone.top - x.zone.bottom) / 2 + BALL_R)); return m <= 0.67 ? 0 : m <= 1.33 ? 1 : m <= 2 ? 2 : 3 }
  const center = (x: Seen) => Math.abs(x.th.x) <= x.zone.halfW && x.th.z >= x.zone.bottom && x.th.z <= x.zone.top
  const spread = (name: string, r: Seen[]) => [name, String(r.length), pct(r, x => x.d <= 0), pct(r, center), ...[0, 1, 2, 3].map(k => pct(r, x => region(x) === k))]
  const head = ['', '공 수', '존(걸침 포함)', '존(공 중심)', '가운데', '테두리', '유인', '크게 밖']
  console.log('\n도착 위치 분포')
  console.log(table([head, spread('전체', all)]))
  console.log(table([head, ...(['get', 'count', 'corner', 'chase', 'high', 'waste'] as const).map(k => spread(k, all.filter(x => x.aim.intent === k)))]))
  console.log(table([head, ...['0-0', '0-1', '0-2', '1-0', '1-1', '1-2', '2-0', '2-1', '2-2', '3-0', '3-1', '3-2'].map(c => spread(c, all.filter(x => `${x.b}-${x.s}` === c)))]))

  console.log('\n제구·커맨드(모든 투수에게 같은 값)')
  console.log(table([['', '존 안', '넣기 존 안', '모서리에서 가운데로', '평균 빗나감(cm)'], ...(['control', 'command'] as const).flatMap(k => [35, 50, 65].map(v => {
    const r = run(list, { [k]: v })
    return [`${k} ${v}`, pct(r, x => x.d <= 0), pct(r.filter(x => x.aim.intent === 'get'), x => x.d <= 0), pct(r.filter(x => x.aim.intent === 'corner'), x => region(x) === 0), avg(r.map(x => Math.hypot(x.th.x - x.aim.x, x.th.z - x.aim.z))).toFixed(1)]
  }))]))

  console.log('\n노리는 결과')
  const on = (on1: boolean, on3: boolean): Situation => ({ on1, on2: false, on3, outs: 0 })
  console.log(table([['상황', '존 안', '평균 높이(존=0~1)'], ...([['없음', undefined], ['1루 주자(땅볼)', on(true, false)], ['3루 주자(삼진·팝업)', on(false, true)]] as const).map(([name, sit]) => {
    const r = run(list, { sit })
    return [name, pct(r, x => x.d <= 0), avg(r.map(x => (x.th.z - x.zone.bottom) / (x.zone.top - x.zone.bottom))).toFixed(2)]
  })]))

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
  for (let i = 0; i < n; i++) { const th = throwPitch(prep, t, { x: (i % 5 - 2) * 17, z: 75 + (Math.floor(i / 5) % 5 - 2) * 17 }, rng); if (callStrike(zoneDistance(th.x, th.z, zone), 0, 3, rng)) hits++ }
  console.log(`\n속도: 공 하나 ${(((performance.now() - t0) * 1e6) / n).toFixed(0)}ns (궤적+판정, 스트라이크 ${(100 * hits / n).toFixed(0)}%)`)
}
