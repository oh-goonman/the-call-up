/**
 * 주루·송구(명세: docs/specs/game-simulation.md): 안타가 몇 루타가 되는지, 앞 주자가 더 가는지, 뜬공 태그업이 되는지를
 * 주자가 베이스에 닿는 시간과 야수가 공을 집어 던져 베이스에 닿는 시간의 차(여유, 초)로 정한다.
 */
import { clamp, logit, sigmoid } from '../../util'
import { HIT_TABLE, LEAGUE } from '../league'
import { createRng } from '../rng'
import { BODY, NO_LEGS, NO_RUN, type Legs, type Run } from '../body'
import type { BattedBallType, FieldPosition, Quality } from '../types'
import { KIND_OF, pickDir, pickZone, ZONE_FIELDERS, zoneMods, type Zone } from '../zones'
import { type ParkGeometry, type WallBounce } from '../../data/parks-geometry'
import { drawBall, type Ball } from './batted'
import { ALIGN, ALIGN_XY, alignFor, AVG_MAN, AVG_MEN, chase, dist, eachSample, FIELD, FT_PER_MPH, groundPlay, outChance, QUALITIES, reactOf, SAMPLES, setupTime, speedOf, TYPES, xy, type Man, type Men } from './field'
import { flightOf } from './flight'
import { EXTRA_K_TABLE, GROUND_K_TABLE } from './tables'

export const RUN = {
  v0: 27, vPer: 0.0035,            // 주자 속도 ft/s (주력 50 기준, 점당 비율)
  accel: 0.4, leg: 94.5,           // 출발 가속 시간(초), 베이스 사이 달리는 거리(피트, 코너 보정 포함)
  tagAccel: 0,                   // 태그업은 베이스를 밟고 서 있다가 출발
  lead: 1.4,                       // 주자의 리드 보정(초, 주자가 이미 베이스에서 떨어져 있다)
  roll: 15, rollSpeed: 20,        // 낙하한 공이 굴러 가는 거리(피트)와 속도
  rebound: { low: 3, normal: 15, high: 22 } as Record<WallBounce, number>,   // 담장에 닿은 공이 안쪽으로 튀어나오는 거리(피트): 낮음은 벽 밑에 남고 높음은 멀리 튄다
  wallDelay: { low: 0.6, normal: 0.3, high: 0.2 } as Record<WallBounce, number>,   // 담장에 닿은 뒤 공을 쥘 수 있게 되기까지(초): 죽은 공은 벽 밑에서 파내야 하고, 잘 튀는 공은 야수 쪽으로 곧장 돌아온다
  gbRetrieve: 235, lineRetrieve: 380, gbSlow: 0.8,    // 내야를 뚫은 땅볼이 외야수에게 가는 거리와 평균 속도 배수
  pick: 0.3, release: 0.5,        // 공을 집어 드는 시간, 던지기 준비 시간(수비력 50 기준, 점당 줄어듦)
  far: 220, farFactor: 0.9,        // 이 거리보다 먼 송구는 속도가 줄어든다
  bat2: 0.7, bat3: 1.7, sBat: 1, // 타자가 2루·3루를 시도하는 여유 기준(초)과 흐릿함
  attempt: 0.3, sAtt: 0.08, sSafe: 0.05,   // 주자가 더 가려고 하는 여유 기준, 시도 흐릿함, 안전 흐릿함
  hitAttempt: 0.1, sHitAtt: 0.25, sHitSafe: 0.12,   // 안타 때 추가 진루: 시도 기준, 주자 판단의 흐릿함(여유를 잘못 읽는 폭), 송구·태그의 흐릿함
  scaleX: 1.07, scaleT: 1.13,      // 리그 평균 2루타·3루타 비율을 맞추는 마지막 보정(시즌 측정)
  styleSec: 1.5,                   // 주루 성향 보정 1당 여유(초)
  tagAttempt: -0.8,                 // 태그업 시도 기준
  tagMisread: 0.1, sTagAtt: 0.15, sTagSafe: 0.08,   // 태그업 송구 아웃: 잘못 읽고 뛰는 기준, 그 흐릿함, 송구·태그의 흐릿함
}

const HOME: [number, number] = [0, 0], B2 = xy(45, 127.28), B3 = xy(0, 90)
const runSpeed = (speed: number) => RUN.v0 * (1 + RUN.vPer * (speed - 50))
/** 주력 speed인 주자가 베이스 n개를 달리는 시간. pace는 다리 길이로 더해지는 최고 속도 몫,
 *  turn은 베이스를 돌 때(n−1번) 평균 몸과 견줘 더 걸리는 시간(평균의 도는 몫은 RUN.leg에 들어 있다) */
export const runTime = (speed: number, n: number, accel = RUN.accel, pace = 0, turn = 0): number => accel + (n * RUN.leg) / (runSpeed(speed) * (1 + pace)) + (n - 1) * turn
/** 야수가 공을 쥔 뒤 to까지 던져 닿는 시간. start는 공을 쫓기 시작한 자리(있으면 달려온 방향만큼 늦어진다) */
export function throwTime(from: [number, number], to: [number, number], m: Man, start?: [number, number]): number {
  const d = dist(from, to), v = (FIELD.armBase + FIELD.armPer * (m.arm - 50)) * FT_PER_MPH * (d > RUN.far ? RUN.farFactor : 1)
  return clamp(RUN.release - FIELD.throwPer * (m.fielding - 50), 0.3, 0.8) + d / v + (start ? setupTime(m, start, from, to) : 0)
}

export type Retrieval = { t: number; at: [number, number]; who: FieldPosition; start: [number, number] }
/** 못 잡은 타구를 야수가 집어 던질 수 있게 되는 시각과 위치, 집는 야수 */
export function retrieve(ball: Ball, zone: Zone, men: Men, wall: number, bounce: WallBounce = 'normal', park?: ParkGeometry): Retrieval {
  const AL = alignFor(park)
  const kind = KIND_OF[zone], f = ball.la >= 8 ? (ball.flight0 ?? flightOf(ball.ev0 ?? ball.ev, ball.la, 1, 0)) : null
  let R: [number, number], tBall: number
  if (f && !((kind === 'in' || kind === 'ifgap' || kind === 'ifline') && f.range <= 165)) {
    const landD = Math.min(f.range, wall), tLand = f.range <= wall ? f.hang : f.hang * (wall / f.range)
    if (landD + RUN.roll >= wall) { // 담장에 닿는다: 반발만큼 안쪽으로 튀어나온 곳에서 집는다
      const reb = RUN.rebound[bounce]
      R = xy(ball.sa, wall - reb); tBall = tLand + (wall - landD) / RUN.rollSpeed + RUN.wallDelay[bounce]
    } else { const rd = landD + RUN.roll; R = xy(ball.sa, rd); tBall = tLand + RUN.roll / RUN.rollSpeed }
  } else if (f) { R = xy(ball.sa, f.range); tBall = f.hang }
  else {
    const vb = Math.max(35, (ball.ev0 ?? ball.ev) * FT_PER_MPH * RUN.gbSlow)
    // 야수 정면 땅볼은 내야에서 처리, 내야를 뚫은 땅볼은 외야수가 집고, 선상 땅볼은 구석까지 굴러 간다
    let rd = kind === 'in' ? 120 : kind === 'ifline' ? Math.min(wall * 0.92, RUN.lineRetrieve) : RUN.gbRetrieve, extra = 0
    if (kind === 'ifline' && rd >= wall * 0.92) { rd -= RUN.rebound[bounce] - RUN.rebound.normal; extra = RUN.wallDelay[bounce] - RUN.wallDelay.normal }   // 선상 땅볼은 구석 담장에 닿는다(보통 반발을 기준으로 더하고 뺀다)
    R = xy(ball.sa, rd); tBall = rd / vb + extra
  }
  let best: Retrieval = { t: 99, at: R, who: 'CF', start: AL.CF }
  for (const pos of Object.keys(ALIGN) as Exclude<FieldPosition, 'C'>[]) {
    const m = men[pos] ?? AVG_MAN, arrive = reactOf(m) + chase(AL[pos], R) / speedOf(m)
    const t = Math.max(tBall, arrive) + RUN.pick
    if (t < best.t) best = { t, at: R, who: pos, start: AL[pos] }
  }
  return best
}

const manOf = (men: Men, pos: FieldPosition): Man => men[pos] ?? AVG_MAN
/** 타자가 2루타 이상이 될 확률과 3루타일 확률(못 잡은 타구, 칸 정규화 전) */
export function batterExtra(ball: Ball, zone: Zone, men: Men, batterSpeed: number, wall: number, bounce: WallBounce = 'normal', park?: ParkGeometry, legs: Legs = NO_LEGS, hold: readonly [number, number] = [0, 0]): { x2: number; x3: number } {
  const r = retrieve(ball, zone, men, wall, bounce, park), m = manOf(men, r.who)
  const m2 = r.t + throwTime(r.at, B2, m, r.start) - runTime(batterSpeed, 2, RUN.accel + legs.lag, legs.pace, legs.turn), m3 = r.t + throwTime(r.at, B3, m, r.start) - runTime(batterSpeed, 3, RUN.accel + legs.lag, legs.pace, legs.turn)
  return { x2: sigmoid((m2 - RUN.bat2 - hold[0]) / RUN.sBat), x3: sigmoid((m3 - RUN.bat3 - hold[1]) / RUN.sBat) }
}

export type Advance = { go: number; out: number; who: FieldPosition }
/** 앞 주자가 못 잡은 타구에서 더 가는 확률(go)과 송구에 잡힐 확률(out). from 1·2루 주자, to 목표(3루·홈) */
export function runnerAdvance(ball: Ball, zone: Zone, men: Men, runnerSpeed: number, wall: number, from: 1 | 2, to: 'third' | 'home', bias = 0, bounce: WallBounce = 'normal', park?: ParkGeometry, run: Run = NO_RUN): Advance {
  const r = retrieve(ball, zone, men, wall, bounce, park), m = manOf(men, r.who)
  const nBases = to === 'home' ? 4 - from : 3 - from
  // 주루 성향(bias, 준족형 +·안정형 −)은 판단과 스타트가 좋아지는 것으로 보고 여유(초)에 더한다
  const margin = r.t + throwTime(r.at, to === 'home' ? HOME : B3, m, r.start) - (runTime(runnerSpeed, nBases, RUN.accel + run.lag, run.pace, run.turn) - RUN.lead) + bias * RUN.styleSec
  const attempt = sigmoid((margin - RUN.hitAttempt) / RUN.sHitAtt), safe = sigmoid(margin / RUN.sHitSafe)
  return { go: attempt * safe, out: attempt * (1 - safe), who: r.who }
}

/** 뜬공이 잡힌 뒤 주자가 태그업으로 더 가는(go)·뛰다 송구에 잡히는(out) 확률. 잡은 지점(낙하 지점)에서 목표까지 송구 대 주자 */
export function tagUp(ball: Ball, catcher: Man, runnerSpeed: number, to: 'third' | 'home', bias = 0, run: Run = NO_RUN, start?: [number, number]): { go: number; out: number } {
  const f = ball.flight0 ?? flightOf(ball.ev0 ?? ball.ev, ball.la, 1, 0), P = xy(ball.sa, f.range)
  const margin = throwTime(P, to === 'home' ? HOME : B3, catcher, start) - runTime(runnerSpeed, 1, RUN.tagAccel + run.lag, run.pace)
  const go = clamp(sigmoid((margin - RUN.tagAttempt) / RUN.sAtt) * sigmoid(margin / RUN.sSafe) + bias, 0, 0.99)
  // 득점 확률은 그대로 두고, 아슬아슬한 송구를 잘못 읽고 뛰다 잡히는 몫만 더한다(태그업은 여유가 0 근처에 몰려 시도 자체를 흐리면 희생플라이가 줄어든다)
  const out = sigmoid((margin - RUN.tagMisread) / RUN.sTagAtt) * (1 - sigmoid(margin / RUN.sTagSafe))
  return { go, out: clamp(out, 0, 1 - go) }
}

// ── 칸 정규화(타자의 2루타·3루타) ──
/** 칸마다 물리 모델의 평균(안타 가중)과 지금 값(칸 확률 × 구역 배수) */
export function sampleExtra(samples = SAMPLES): Record<string, { x2: number; x3: number; t2: number; t3: number; kx: number; kt: number }> {
  const out: Record<string, { x2: number; x3: number; t2: number; t3: number; kx: number; kt: number }> = {}
  for (const t of TYPES) for (const q of QUALITIES) {
    let w = 0, wx = 0, wt2 = 0, wxt = 0, wx3 = 0, wt3 = 0
    eachSample(0x2b7e + TYPES.indexOf(t) * 13 + QUALITIES.indexOf(q), t, q, samples, (ball, zone, wall) => {
      const hit = 1 - outChance(ball, zone, AVG_MEN, 50, wall)!, e = batterExtra(ball, zone, AVG_MEN, 50, wall), zm = zoneMods(t, zone)
      w += hit; wx += hit * e.x2; wt2 += hit * HIT_TABLE[t][q].xbh * zm.xbh
      wxt += hit * e.x2; wx3 += hit * e.x2 * e.x3; wt3 += hit * e.x2 * HIT_TABLE[t][q].triple * zm.tri
    })
    out[`${t}${q}`] = { x2: wx / w, x3: wx3 / (wxt || 1), t2: wt2 / w, t3: wt3 / (wxt || 1), kx: wx > 0 ? wt2 / wx : 1, kt: wx3 > 0 ? wt3 / wx3 : 1 }
  }
  return out
}
/** 장타 정규화 배수를 표본으로 계산한다(시험과 표 생성용). 경기에서는 tables.ts의 표를 쓴다 */
export const computeExtraK = (): Record<string, { kx: number; kt: number }> => Object.fromEntries(Object.entries(sampleExtra()).map(([k, v]) => [k, { kx: v.kx, kt: v.kt }]))
export const EXTRA_K: Record<string, { kx: number; kt: number }> = EXTRA_K_TABLE

/** 안타가 장타(2루타 이상)일 확률과 그 가운데 3루타일 확률(칸 정규화 후). 포수 앞 구역은 null */
export function extraOdds(type: BattedBallType, quality: Quality, ball: Ball, zone: Zone, men: Men, batterSpeed: number, wall: number, bounce: WallBounce = 'normal', park?: ParkGeometry, legs?: Legs): { xbh: number; triple: number } | null {
  if (zone === 'C') return null
  const e = batterExtra(ball, zone, men, batterSpeed, wall, bounce, park, legs), k = EXTRA_K[`${type}${quality}`]
  return { xbh: Math.min(1, e.x2 * k.kx * RUN.scaleX), triple: Math.min(0.5, e.x3 * k.kt * RUN.scaleT) }
}

// ── D2: 땅볼 아웃 때 병살과 주자 진루 ──
export const GROUND = {
  turn: 0.55,                      // 피벗 야수가 공을 받아 2루를 밟고 던지기까지(초, 수비력 50 기준, 점당 줄어듦)
  batter: 4.5,                     // 병살 경쟁에서 타자의 1루 도달 시간(초, 주력 50 기준)
  sForce: 0.25, sDp: 0.3,          // 2루 강제 여유·1루 여유의 흐릿함(초)
  advA: 0.0, advS: 0.5,            // 땅볼 아웃 때 주자 진루: 여유 기준과 흐릿함(초)
  dpMean: 0.55, advMean: 0.5,      // 병살·진루 평균 확률. 칸 정규화가 맞춘다(병살은 팀 경기당 약 0.9개가 되게)
  cap: 0.97,
}
const armSpeed = (m: Man) => (FIELD.armBase + FIELD.armPer * (m.arm - 50)) * FT_PER_MPH
const release = (m: Man) => clamp(RUN.release - FIELD.throwPer * (m.fielding - 50), 0.3, 0.8)

/** 땅볼을 처리한 야수(at)의 병살 확률(정규화 전). 1루 주자가 2루에서 잡히고, 피벗이 1루에서 타자를 잡는다 */
export function doublePlayRaw(ball: Ball, men: Men, at: Exclude<FieldPosition, 'C'>, batterSpeed: number, runnerSpeed: number, legs: Legs = NO_LEGS, runner: Run = NO_RUN): number {
  const m = manOf(men, at), g = groundPlay(m, ALIGN_XY[at], ball, batterSpeed, legs)
  const pivot = manOf(men, at === 'SS' ? '2B' : 'SS')
  const tAt2 = g.tBall + release(m) + setupTime(m, ALIGN_XY[at], g.P, B2, g.stretch) + dist(g.P, B2) / armSpeed(m)
  const force = (runTime(runnerSpeed, 1, RUN.accel + runner.lag, runner.pace) - RUN.lead) - tAt2
  const turn = clamp(GROUND.turn - FIELD.throwPer * (pivot.fielding - 50), 0.3, 0.9)
  const tBat = GROUND.batter - FIELD.runnerPer * (batterSpeed - 50) - BODY.firstRun * (legs.pace ?? 0) + legs.lag + legs.side
  const margin = tBat - (tAt2 + turn + dist(B2, xy(90, 90)) / armSpeed(pivot))
  return sigmoid(force / GROUND.sForce) * sigmoid(margin / GROUND.sDp)
}
/** 땅볼 아웃 때 3루 주자가 홈으로(from 3), 2루 주자가 3루로(from 2) 가는 확률(정규화 전) */
export function groundAdvanceRaw(ball: Ball, men: Men, at: Exclude<FieldPosition, 'C'>, runnerSpeed: number, from: 2 | 3, run: Run = NO_RUN): number {
  const m = manOf(men, at), g = groundPlay(m, ALIGN_XY[at], ball, 50)
  const to = from === 3 ? HOME : B3, tBall = g.tBall + release(m) + setupTime(m, ALIGN_XY[at], g.P, to, g.stretch) + dist(g.P, to) / armSpeed(m)
  const margin = tBall - (runTime(runnerSpeed, 1, RUN.tagAccel + run.lag, run.pace) - RUN.lead)
  return sigmoid((margin - GROUND.advA) / GROUND.advS)
}

/** 칸 정규화: 땅볼 아웃으로 이어지는 표본(평균 야수·평균 주자)에서 평균이 옛 값과 같도록 */
/** 땅볼 아웃 정규화 배수를 표본으로 계산한다(시험과 표 생성용). 경기에서는 tables.ts의 표를 쓴다 */
export function computeGroundK(): { dp: number; adv3: number; adv2: number } {
  const rng = createRng(0x6d2b), N = 6000, shares = Object.entries(LEAGUE.quality) as [Quality, number][]
  let w = 0, dp = 0, a3 = 0, a2 = 0
  for (let i = 0; i < N; i++) {
    let u = rng.next() * shares.reduce((x, [, v]) => x + v, 0), q: Quality = 'weak'
    for (const [k, v] of shares) { if ((u -= v) < 0) { q = k; break } }
    const zone = pickZone('GB', pickDir(0.4, 0, rng), false, 50, rng), ball = drawBall(rng, 'GB', q, zone, 50)
    ball.ev0 = ball.ev
    if (zone === 'C') continue
    const at = ZONE_FIELDERS[zone][0] as Exclude<FieldPosition, 'C'>
    const wt = outChance(ball, zone, AVG_MEN, 50, 400)!
    w += wt; dp += wt * doublePlayRaw(ball, AVG_MEN, at, 50, 50); a3 += wt * groundAdvanceRaw(ball, AVG_MEN, at, 50, 3); a2 += wt * groundAdvanceRaw(ball, AVG_MEN, at, 50, 2)
  }
  return { dp: GROUND.dpMean / (dp / w), adv3: GROUND.advMean / (a3 / w), adv2: GROUND.advMean / (a2 / w) }
}
const GROUND_K: { dp: number; adv3: number; adv2: number } = GROUND_K_TABLE
export const groundDoublePlay = (ball: Ball, men: Men, at: FieldPosition, batterSpeed: number, runnerSpeed: number, legs?: Legs, runner?: Run): number | null =>
  at === 'C' ? null : Math.min(GROUND.cap, doublePlayRaw(ball, men, at, batterSpeed, runnerSpeed, legs, runner) * GROUND_K.dp)
export const groundAdvance = (ball: Ball, men: Men, at: FieldPosition, runnerSpeed: number, from: 2 | 3, run?: Run): number | null =>
  at === 'C' ? null : Math.min(GROUND.cap, groundAdvanceRaw(ball, men, at, runnerSpeed, from, run) * (from === 3 ? GROUND_K.adv3 : GROUND_K.adv2))
export { GROUND_K }

// ── D3: 도루와 견제 ──
export const STEAL_P = {
  jump: 0.3, lead: 12, accel: 0.5,         // 출발 반응(초), 리드(피트), 가속 시간
  delivery: 1.25, exchange: 0.65, tag: 0.2,// 투구 동작, 포수 공 교환(수비력 50), 태그(초)
  sigma: 0.22,                             // 성공·실패의 흐릿함(초)
  fastball: 93.5, perVelocity: 0.3,        // 평균 직구 구속(mph)과 구속 능력치 점당 증가
  avgSafe: 0.78,                           // 평균 배터리·평균 주자의 성공 확률(옛 엔진과 같다)
  attemptDouble: 0.3,                      // 시도 확률이 두 배가 되는 배터리 여유 차이(초)
  eagerScale: 1.04,                        // 선수 분포에서 평균 시도 횟수를 옛 엔진에 맞추는 보정(시즌 측정)
}
/** 배터리가 도루를 막는 시간(초): 투구 동작 + 공의 비행 + 포수 교환 + 송구 + 태그. toBase 1은 2루(127 ft), 2는 3루(90 ft) */
export function batteryTime(toBase: 1 | 2, catcher: Man, pitcherVelocity: number): number {
  const mph = STEAL_P.fastball + STEAL_P.perVelocity * (pitcherVelocity - 50), flight = 60.5 / (mph * FT_PER_MPH)
  const exch = clamp(STEAL_P.exchange - FIELD.throwPer * (catcher.fielding - 50), 0.4, 0.9)
  return STEAL_P.delivery + flight + exch + (toBase === 1 ? 127.3 : 90) / armSpeed(catcher) + STEAL_P.tag
}
/** 주자가 리드에서 다음 베이스까지 가는 시간(초) */
export const stealRun = (speed: number, pace = 0): number => STEAL_P.jump + STEAL_P.accel + (90 - STEAL_P.lead) / (runSpeed(speed) * (1 + pace))
const stealMargin = (toBase: 1 | 2, runnerSpeed: number, catcher: Man, velocity: number, pace = 0): number => batteryTime(toBase, catcher, velocity) - stealRun(runnerSpeed, pace)
// 평균 배터리·평균 주자에서 성공 확률이 avgSafe가 되도록 베이스마다 기준을 맞춘다
const STEAL_BIAS: Record<1 | 2, number> = { 1: STEAL_P.sigma * logit(STEAL_P.avgSafe) - stealMargin(1, 50, AVG_MAN, 50), 2: STEAL_P.sigma * logit(STEAL_P.avgSafe) - stealMargin(2, 50, AVG_MAN, 50) }
/** 도루 성공 확률(from 0 = 1루에서 2루, 1 = 2루에서 3루) */
export function stealSafe(from: 0 | 1, runnerSpeed: number, catcher: Man, velocity: number, run: Run = NO_RUN): number {
  const b = (from + 1) as 1 | 2
  return clamp(sigmoid((stealMargin(b, runnerSpeed, catcher, velocity, run.pace) - run.lag + STEAL_BIAS[b]) / STEAL_P.sigma), 0.3, 0.97)
}
/** 도루 시도 확률에 곱하는 배수: 배터리가 느릴수록(여유가 클수록) 더 자주 달린다. 평균 배터리에서 1 */
export function stealEager(from: 0 | 1, runnerSpeed: number, catcher: Man, velocity: number): number {
  const b = (from + 1) as 1 | 2
  return clamp(2 ** ((stealMargin(b, runnerSpeed, catcher, velocity) - stealMargin(b, runnerSpeed, AVG_MAN, 50)) / STEAL_P.attemptDouble) * STEAL_P.eagerScale, 0.4, 2.6)
}

export const PICK = {
  leadBase: 11, leadPer: 0.04,   // 리드(피트)와 주력 점당 증가
  dive: 0.2, switch: 0.45, tag: 0.25, tagPer: 0.001, // 다이빙, 투구 동작 전환, 1루수 포구·태그(수비력 50, 점당 줄어듦)
  throwBase: 78, throwPer: 0.2,  // 투수의 견제 송구 mph(구속 50 기준, 점당)
  sigma: 0.3, attemptDouble: 40, // 견제 시도 빈도가 두 배가 되는 주력 차이
}
function pickRaw(runnerSpeed: number, velocity: number, firstFielding: number): number {
  const lead = PICK.leadBase + PICK.leadPer * (runnerSpeed - 50), back = PICK.dive + lead / (runSpeed(runnerSpeed) * 1.1)
  const throwT = PICK.switch + 90 / ((PICK.throwBase + PICK.throwPer * (velocity - 50)) * FT_PER_MPH) + clamp(PICK.tag - PICK.tagPer * (firstFielding - 50), 0.1, 0.4)
  return sigmoid((back - throwT) / PICK.sigma) * 2 ** ((runnerSpeed - 50) / PICK.attemptDouble)
}
const PICK_AVG = pickRaw(50, 50, 50)
/** 견제사 확률에 곱하는 배수(평균 1): 빠른 주자·느린 구속·수비력 낮은 1루수는 바뀐다 */
export const pickoffMult = (runnerSpeed: number, velocity: number, firstFielding: number): number => clamp(pickRaw(runnerSpeed, velocity, firstFielding) / PICK_AVG, 0.2, 4)
