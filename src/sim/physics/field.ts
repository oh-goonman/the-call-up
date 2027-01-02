/**
 * 수비 물리(명세: docs/specs/game-simulation.md): 인플레이 타구(홈런 제외)가 아웃이 되는지를 야수가 닿는지로 정한다.
 * 공중 타구는 낙하 지점·체공 시간, 땅볼은 타구 경로와 1루 송구 대 타자 주력으로 계산한다. 장타·주루는 여기서 다루지 않는다.
 * 칸(종류, 질)마다 평균 안타율이 지금 값과 같도록 정규화한다(FIELD_K). 그래서 리그 평균은 그대로이고 타구·야수마다 달라진다.
 */
import { fenceAt, type ParkGeometry } from '../../data/parks-geometry'
import { clamp, sigmoid } from '../../util'
import { HIT_TABLE } from '../league'
import { createRng } from '../rng'
import { NO_LEGS, type Legs } from '../body'
import type { BattedBallType, FieldPosition, Quality } from '../types'
import { canHomer, DEFAULT_PARK, isHomer, AVERAGE_DAY } from './park'
import { KIND_OF, pickDir, pickZone, ZONE_FIELDERS, zoneMods, type Zone } from '../zones'
import { drawBall, type Ball } from './batted'
import { BODY } from '../body'
import { flightOf, type Flight } from './flight'
import { FIELD_K_TABLE } from './tables'

export type Man = { speed: number; fielding: number; arm: number; reach?: number; up?: number; lag?: number }   // 뒤 셋은 체형(body.ts). 없으면 평균
export type Men = Partial<Record<FieldPosition, Man>>
export const AVG_MAN: Man = { speed: 50, fielding: 50, arm: 50 }

/** 표준 정렬: 좌우각(도, 좌측 파울 라인 0~우측 90)과 홈에서의 거리(피트) */
export const ALIGN: Record<Exclude<FieldPosition, 'C'>, { sa: number; d: number }> = {
  '1B': { sa: 78, d: 105 }, '2B': { sa: 62, d: 135 }, SS: { sa: 28, d: 135 }, '3B': { sa: 12, d: 105 },
  LF: { sa: 22, d: 290 }, CF: { sa: 45, d: 320 }, RF: { sa: 68, d: 290 },
}
/** 보정 상수 */
export const FIELD = {
  v0: 23.6, vPer: 0.04,            // 야수 속도 ft/s (주력 50 기준, 점당)
  react: 0.75, reactPer: 0.003, reactMax: 0.9,   // 출발이 늦는 시간(초, 수비력 50 기준, 점당 줄어듦)
  reach: 4,                          // 몸을 던지거나 뛰어올라 더 닿는 거리(피트)
  sigma: 6,                          // 도달 여유의 흐릿함(피트)
  gbSlow: 0.75,                      // 땅볼의 평균 속도 / 타구 속도
  throwBase: 0.95, throwPer: 0.003, // 글러브에서 손을 떠나는 시간(초, 수비력 50 기준, 점당 줄어듦)
  throwMin: 0.75, throwMax: 1.15,
  dive: 0.5,                         // 몸을 끝까지 던져 잡았을 때 더 걸리는 시간(초)
  turn: 0.4, turnRun: 15,            // 달려온 반대쪽으로 던질 때 더 걸리는 시간(초)과, 그 값이 다 걸리는 이동 거리(피트)
  handsPer: 0.006, handsMin: 0.6, handsMax: 1.4,   // 위 두 시간은 수비력 50에서 점당 줄어든다
  armBase: 70, armPer: 0.4,          // 송구 속도 mph(어깨 50 기준, 점당)
  runner: 4.35, runnerPer: 0.016,   // 타자의 1루 도달 시간(초, 주력 50 기준, 점당 줄어듦)
  runnerSigma: 0.3,                  // 송구 경쟁의 흐릿함(초)
  overHead: 14,                      // 내야를 넘는 타구가 이 높이(피트) 위로 지나면 못 잡는다
  wallFactor: 0.35,                  // 담장에 맞는 타구를 잡을 확률 배수
  back: 2, fwd: 0.6,               // 공중 타구에서 뒤로(홈에서 멀어지는 쪽) 달리면 느리고(거리 배수) 앞으로 달리면 빠르다
  gbReact: 0.33, gbSigma: 6,         // 땅볼 전용: 반응 시간과 흐릿함
  hitScale: 1.03,                    // 리그 평균 BABIP를 옛 엔진에 맞추는 마지막 보정(시즌 측정)
  floor: 0.01, cap: 0.985,
}

export const FT_PER_MPH = 1.4667
const RAD = Math.PI / 180
export const xy = (sa: number, d: number): [number, number] => { const t = (sa - 45) * RAD; return [d * Math.sin(t), d * Math.cos(t)] }
/** 표준 정렬의 좌표(고정) */
export const ALIGN_XY = {} as Record<Exclude<FieldPosition, 'C'>, [number, number]>
export const dist = (a: [number, number], b: [number, number]) => { const dx = a[0] - b[0], dy = a[1] - b[1]; return Math.sqrt(dx * dx + dy * dy) }   // Math.hypot보다 빠르다
const FIRST = xy(90, 90)
for (const [p, a] of Object.entries(ALIGN)) ALIGN_XY[p as Exclude<FieldPosition, 'C'>] = xy(a.sa, a.d)
/**
 * 구장에 맞춘 정렬: 외야수는 그 방향 담장 거리에 맞춰 선다(표준형 구장에서 ALIGN의 깊이가 되도록, 담장까지 남기는 거리를 같게 둔다).
 * 내야수는 구장과 상관없이 같은 자리다. 구장이 없으면 표준 정렬(ALIGN_XY).
 */
const OF_POS = ['LF', 'CF', 'RF'] as const
const ALIGN_MEMO = new WeakMap<ParkGeometry, Record<Exclude<FieldPosition, 'C'>, [number, number]>>()
let OF_GAP: Record<(typeof OF_POS)[number], number> | null = null
export function alignFor(park?: ParkGeometry): Record<Exclude<FieldPosition, 'C'>, [number, number]> {
  if (!park) return ALIGN_XY
  let a = ALIGN_MEMO.get(park)
  if (!a) {
    OF_GAP ??= Object.fromEntries(OF_POS.map(p => [p, fenceAt(DEFAULT_PARK, ALIGN[p].sa).dist - ALIGN[p].d])) as Record<(typeof OF_POS)[number], number>
    a = { ...ALIGN_XY }
    for (const p of OF_POS) a[p] = xy(ALIGN[p].sa, clamp(fenceAt(park, ALIGN[p].sa).dist - OF_GAP[p], 240, 345))
    ALIGN_MEMO.set(park, a)
  }
  return a
}
export const speedOf = (m: Man) => FIELD.v0 + FIELD.vPer * (m.speed - 50)
export const reactOf = (m: Man) => clamp(FIELD.react - FIELD.reactPer * (m.fielding - 50), 0.2, FIELD.reactMax) + (m.lag ?? 0)

/**
 * 공을 잡을 때의 자세와 방향 때문에 송구가 늦어지는 시간(초). start에서 달려 at에서 잡아 to로 던진다.
 * 달려온 방향이 송구 방향과 같으면 0, 반대면 가장 크다. stretch는 몸을 던진 정도(0 선 채로, 1 끝까지)
 */
export function setupTime(m: Man, start: [number, number], at: [number, number], to: [number, number], stretch = 0): number {
  const mx = at[0] - start[0], my = at[1] - start[1], tx = to[0] - at[0], ty = to[1] - at[1]
  const run = Math.sqrt(mx * mx + my * my), len = Math.sqrt(tx * tx + ty * ty)
  const turn = run < 1 || len < 1 ? 0 : FIELD.turn * (1 - (mx * tx + my * ty) / (run * len)) / 2 * Math.min(1, run / FIELD.turnRun)
  return (FIELD.dive * stretch + turn) * clamp(1 - FIELD.handsPer * (m.fielding - 50), FIELD.handsMin, FIELD.handsMax)
}

/** 공중 타구를 쫓는 실효 거리: 옆으로는 그대로, 뒤로는 멀리, 앞으로는 가깝게 센다 */
export function chase(from: [number, number], to: [number, number]): number {
  const fd = Math.sqrt(from[0] * from[0] + from[1] * from[1]) || 1, ux = from[0] / fd, uy = from[1] / fd
  const wx = to[0] - from[0], wy = to[1] - from[1], rad = wx * ux + wy * uy, lat = Math.abs(-wx * uy + wy * ux)
  const r = rad * (rad > 0 ? FIELD.back : FIELD.fwd)
  return Math.sqrt(lat * lat + r * r)
}

/** 공중 타구를 잡을 지점·시간과 배수(담장에 맞는 타구는 잡기 어렵다). 내야수 머리 위로 넘는 타구는 null */
function airTarget(ball: Ball, f: Flight, zone: Zone, wall: number): { P: [number, number]; T: number; k: number; over?: number } | null {
  const kind = KIND_OF[zone], infield = kind === 'in' || kind === 'ifgap' || kind === 'ifline'
  let d: number, T: number, k = 1, over: number | undefined
  if (infield) {
    if (f.range <= 165) { d = f.range; T = f.hang } else {
      over = f.height(125)
      if (over > FIELD.overHead + BODY.upMax) return null   // 누구의 머리 위로도 넘어간다
      d = 125; T = f.hang * (125 / f.range)
    }
  } else if (f.range >= wall) { d = wall; T = f.hang * (wall / f.range); k = FIELD.wallFactor }
  else { d = f.range; T = f.hang }
  return { P: xy(ball.sa, d), T, k, over }
}
const airOut = (m: Man, from: [number, number], t: { P: [number, number]; T: number; k: number }): number =>
  t.k * sigmoid((speedOf(m) * (t.T - reactOf(m)) + FIELD.reach + (m.reach ?? 0) - chase(from, t.P)) / FIELD.sigma)

/** 땅볼 처리: 야수가 공을 가로막는 지점(r)과 그때까지 공이 가는 시간(tBall), 닿을 확률(reach), 1루 아웃 확률(out) */
export function groundPlay(m: Man, from: [number, number], ball: Ball, batterSpeed: number, legs: Legs = NO_LEGS): { reach: number; r: number; P: [number, number]; tBall: number; out: number; stretch: number } {
  const vb = Math.max(35, (ball.ev0 ?? ball.ev) * FT_PER_MPH * FIELD.gbSlow), v = speedOf(m), re = reactOf(m) - FIELD.react + FIELD.gbReact
  // 타구 경로 위 r 지점까지 야수의 거리: |F − r·u|² = r² − 2r(F·u) + |F|² (u는 타구 방향 단위 벡터)
  const t = (ball.sa - 45) * RAD, ux = Math.sin(t), uy = Math.cos(t), fu = from[0] * ux + from[1] * uy, f2 = from[0] * from[0] + from[1] * from[1]
  let best = -1e9, bestR = 60, first = -1
  for (let r = 40; r <= 180; r += 5) {
    const margin = v * (r / vb - re) + FIELD.reach + (m.reach ?? 0) - Math.sqrt(Math.max(0, r * r - 2 * r * fu + f2))
    if (margin > best) { best = margin; bestR = r }
    if (first < 0 && margin >= 0) first = r
  }
  const r = first > 0 ? first : bestR, reach = sigmoid(best / FIELD.gbSigma)
  const P = xy(ball.sa, r), arm = (FIELD.armBase + FIELD.armPer * (m.arm - 50)) * FT_PER_MPH
  // 선 채로 닿으려면 여유가 reach 이상이어야 한다. 모자란 만큼 몸을 던진다
  const stretch = clamp((FIELD.reach - best) / FIELD.reach, 0, 1)
  const tFielded = r / vb + clamp(FIELD.throwBase - FIELD.throwPer * (m.fielding - 50), FIELD.throwMin, FIELD.throwMax) + setupTime(m, from, P, FIRST, stretch) + dist(P, FIRST) / arm
  const tRunner = FIELD.runner - FIELD.runnerPer * (batterSpeed - 50) - BODY.firstRun * (legs.pace ?? 0) + legs.lag + legs.side
  return { reach, r, P, tBall: r / vb, out: reach * sigmoid((tRunner - tFielded) / FIELD.runnerSigma), stretch }
}
const groundOut = (m: Man, from: [number, number], ball: Ball, batterSpeed: number, legs?: Legs): number => groundPlay(m, from, ball, batterSpeed, legs).out
const INFIELDERS = new Set<FieldPosition>(['1B', '2B', 'SS', '3B'])

/** 그 구역을 맡은 야수(들)가 이 타구를 아웃으로 만들 확률. 포수 앞 구역은 계산하지 않는다(null) */
export function outChance(ball: Ball, zone: Zone, men: Men, batterSpeed: number, wall: number, park?: ParkGeometry, legs?: Legs): number | null {
  const AL = alignFor(park)
  if (zone === 'C') return null
  let best = 0
  const f = ball.la >= 8 ? (ball.flight0 ?? flightOf(ball.ev0 ?? ball.ev, ball.la, 1, 0)) : null
  if (f) {
    // 공중 타구는 가장 잘 닿는 야수가 잡는다(내야 뜬공을 외야수가 받는 일도 있다)
    const t = airTarget(ball, f, zone, wall)
    if (!t) return FIELD.floor
    for (const pos of Object.keys(AL) as Exclude<FieldPosition, 'C'>[]) {
      const m = men[pos] ?? AVG_MAN
      if (t.over !== undefined && t.over > FIELD.overHead + (INFIELDERS.has(pos) ? m.up ?? 0 : 0)) continue   // 머리 위로 넘어간다
      best = Math.max(best, airOut(m, AL[pos], t))
    }
  } else {
    // 땅볼은 그 구역을 맡은 야수
    for (const pos of ZONE_FIELDERS[zone]) { if (pos !== 'C') best = Math.max(best, groundOut(men[pos] ?? AVG_MAN, AL[pos], ball, batterSpeed, legs)) }
  }
  return clamp(best, FIELD.floor, FIELD.cap)
}

export const TYPES: BattedBallType[] = ['GB', 'LD', 'FB', 'PU'], QUALITIES: Quality[] = ['weak', 'medium', 'hard', 'barrel']
export const SAMPLES = 5000
/** 한 칸의 타구 표본(표준 구장·평균 날씨, 고정 시드). 포수 앞 타구와 홈런은 안타 판정에 오지 않아 뺀다 */
export function eachSample(seed: number, t: BattedBallType, q: Quality, samples: number, use: (ball: Ball, zone: Zone, wall: number) => void): void {
  const rng = createRng(seed)
  for (let i = 0; i < samples; i++) {
    const zone = pickZone(t, pickDir(0.4, 0, rng), false, 50, rng), ball = drawBall(rng, t, q, zone, 50)
    ball.ev0 = ball.ev
    if (zone === 'C') continue
    if (ball.la >= 8) ball.flight0 = flightOf(ball.ev, ball.la, 1, 0)
    const wall = fenceAt(DEFAULT_PARK, ball.sa).dist
    if (canHomer(zone) && isHomer(ball, AVERAGE_DAY, DEFAULT_PARK)) continue
    use(ball, zone, wall)
  }
}
export const AVG_MEN: Men = Object.fromEntries(Object.keys(ALIGN).map(p => [p, AVG_MAN]))
/** 칸마다 물리 모델의 평균 안타율(phys)과 지금 값(칸 확률 × 구역 배수, target). 평균 야수·표준 구장·평균 날씨, 고정 시드 표본 */
export function sampleCells(samples = SAMPLES): Record<string, { phys: number; target: number }> {
  const out: Record<string, { phys: number; target: number }> = {}
  for (const t of TYPES) for (const q of QUALITIES) {
    let phys = 0, target = 0, n = 0
    eachSample(0x7f1e + TYPES.indexOf(t) * 11 + QUALITIES.indexOf(q), t, q, samples, (ball, zone, wall) => {
      phys += 1 - outChance(ball, zone, AVG_MEN, 50, wall)!
      target += HIT_TABLE[t][q].hit * zoneMods(t, zone).hit
      n++
    })
    out[`${t}${q}`] = { phys: phys / n, target: target / n }
  }
  return out
}
/** 칸마다 평균 안타율을 지금 값에 맞추는 배수 */
/** 칸 정규화 배수를 표본으로 계산한다(시험과 표 생성용). 경기에서는 미리 계산해 둔 표(tables.ts)를 쓴다 */
export const computeFieldK = (): Record<string, number> => Object.fromEntries(Object.entries(sampleCells()).map(([k, v]) => [k, v.phys > 0 ? v.target / v.phys : 1]))
export const FIELD_K: Record<string, number> = FIELD_K_TABLE

/** 안타 확률(홈런 제외, 장타 여부와 무관): 못 잡을 확률 × 칸 정규화. 포수 앞 구역은 null */
export function fieldHit(type: BattedBallType, quality: Quality, ball: Ball, zone: Zone, men: Men, batterSpeed: number, wall: number, park?: ParkGeometry, legs?: Legs): number | null {
  const o = outChance(ball, zone, men, batterSpeed, wall, park, legs)
  return o === null ? null : clamp((1 - o) * FIELD_K[`${type}${quality}`] * FIELD.hitScale, 0, FIELD.cap)
}
