/**
 * 주루·송구 1단계(설계: docs/design/physics-running.md): 안타가 몇 루타가 되는지, 앞 주자가 더 가는지, 뜬공 태그업이 되는지를
 * 주자가 베이스에 닿는 시간과 야수가 공을 집어 던져 베이스에 닿는 시간의 차(여유, 초)로 정한다.
 */
import { clamp } from '../../util'
import { HIT_TABLE } from '../league'
import { createRng } from '../rng'
import type { BattedBallType, FieldPosition, Quality } from '../types'
import { KIND_OF, pickDir, pickZone, zoneMods, type Zone } from '../zones'
import { fenceAt } from '../../data/parks-geometry'
import { drawBall, type Ball } from './batted'
import { ALIGN, AVG_MAN, AVG_MEN, chase, dist, FIELD, FT_PER_MPH, outChance, reactOf, sig, speedOf, xy, type Man, type Men } from './field'
import { flightOf } from './flight'
import { AVERAGE_DAY, canHomer, DEFAULT_PARK, isHomer } from './park'

export const RUN = {
  v0: 27, vPer: 0.0035,            // 주자 속도 ft/s (주력 50 기준, 점당 비율)
  accel: 0.4, leg: 94.5,           // 출발 가속 시간(초), 베이스 사이 달리는 거리(피트, 코너 보정 포함)
  tagAccel: 0,                   // 태그업은 베이스를 밟고 서 있다가 출발
  lead: 1.4,                       // 주자의 리드 보정(초, 주자가 이미 베이스에서 떨어져 있다)
  roll: 15, rollSpeed: 20,         // 낙하한 공이 굴러 가는 거리(피트)와 속도
  gbRetrieve: 235, lineRetrieve: 380, gbSlow: 0.8,    // 내야를 뚫은 땅볼이 외야수에게 가는 거리와 평균 속도 배수
  pick: 0.3, release: 0.5,        // 공을 집어 드는 시간, 던지기 준비 시간(수비력 50 기준, 점당 줄어듦)
  far: 220, farFactor: 0.9,        // 이 거리보다 먼 송구는 속도가 줄어든다
  bat2: -0.5, bat3: 0.6, sBat: 1,// 타자가 2루·3루를 시도하는 여유 기준(초)과 흐릿함
  attempt: 0.3, sAtt: 0.08, sSafe: 0.05,   // 주자가 더 가려고 하는 여유 기준, 시도 흐릿함, 안전 흐릿함
  scaleX: 1.07, scaleT: 1.13,      // 리그 평균 2루타·3루타 비율을 맞추는 마지막 보정(시즌 측정)
  tagAttempt: -0.8,                 // 태그업 시도 기준
}

const HOME: [number, number] = [0, 0], B2 = xy(45, 127.28), B3 = xy(0, 90)
const runSpeed = (speed: number) => RUN.v0 * (1 + RUN.vPer * (speed - 50))
/** 주력 speed인 주자가 베이스 n개를 달리는 시간 */
export const runTime = (speed: number, n: number, accel = RUN.accel): number => accel + (n * RUN.leg) / runSpeed(speed)
/** 야수가 공을 쥔 뒤 to까지 던져 닿는 시간 */
export function throwTime(from: [number, number], to: [number, number], m: Man): number {
  const d = dist(from, to), v = (FIELD.armBase + FIELD.armPer * (m.arm - 50)) * FT_PER_MPH * (d > RUN.far ? RUN.farFactor : 1)
  return clamp(RUN.release - FIELD.throwPer * (m.fielding - 50), 0.3, 0.8) + d / v
}

export type Retrieval = { t: number; at: [number, number]; who: FieldPosition }
/** 못 잡은 타구를 야수가 집어 던질 수 있게 되는 시각과 위치, 집는 야수 */
export function retrieve(ball: Ball, zone: Zone, men: Men, wall: number): Retrieval {
  const kind = KIND_OF[zone], f = ball.la >= 8 ? (ball.flight0 ?? flightOf(ball.ev0 ?? ball.ev, ball.la, 1, 0)) : null
  let R: [number, number], tBall: number
  if (f && !((kind === 'in' || kind === 'ifgap' || kind === 'ifline') && f.range <= 165)) {
    const landD = Math.min(f.range, wall), tLand = f.range <= wall ? f.hang : f.hang * (wall / f.range), rd = Math.min(landD + RUN.roll, wall)
    R = xy(ball.sa, rd); tBall = tLand + (rd - landD) / RUN.rollSpeed
  } else if (f) { R = xy(ball.sa, f.range); tBall = f.hang }
  else {
    const vb = Math.max(35, (ball.ev0 ?? ball.ev) * FT_PER_MPH * RUN.gbSlow)
    // 야수 정면 땅볼은 내야에서 처리, 내야를 뚫은 땅볼은 외야수가 집고, 선상 땅볼은 구석까지 굴러 간다
    const rd = kind === 'in' ? 120 : kind === 'ifline' ? Math.min(wall * 0.92, RUN.lineRetrieve) : RUN.gbRetrieve
    R = xy(ball.sa, rd); tBall = rd / vb
  }
  let best: Retrieval = { t: 99, at: R, who: 'CF' }
  for (const pos of Object.keys(ALIGN) as Exclude<FieldPosition, 'C'>[]) {
    const m = men[pos] ?? AVG_MAN, a = ALIGN[pos], arrive = reactOf(m) + chase(xy(a.sa, a.d), R) / speedOf(m)
    const t = Math.max(tBall, arrive) + RUN.pick
    if (t < best.t) best = { t, at: R, who: pos }
  }
  return best
}

const manOf = (men: Men, pos: FieldPosition): Man => men[pos] ?? AVG_MAN
/** 타자가 2루타 이상이 될 확률과 3루타일 확률(못 잡은 타구, 칸 정규화 전) */
export function batterExtra(ball: Ball, zone: Zone, men: Men, batterSpeed: number, wall: number): { x2: number; x3: number } {
  const r = retrieve(ball, zone, men, wall), m = manOf(men, r.who)
  const m2 = r.t + throwTime(r.at, B2, m) - runTime(batterSpeed, 2), m3 = r.t + throwTime(r.at, B3, m) - runTime(batterSpeed, 3)
  return { x2: sig((m2 - RUN.bat2) / RUN.sBat), x3: sig((m3 - RUN.bat3) / RUN.sBat) }
}

export type Advance = { go: number; out: number; who: FieldPosition }
/** 앞 주자가 못 잡은 타구에서 더 가는 확률(go)과 송구에 잡힐 확률(out). from 1·2루 주자, to 목표(3루·홈) */
export function runnerAdvance(ball: Ball, zone: Zone, men: Men, runnerSpeed: number, wall: number, from: 1 | 2, to: 'third' | 'home', bias = 0): Advance {
  const r = retrieve(ball, zone, men, wall), m = manOf(men, r.who)
  const nBases = to === 'home' ? 4 - from : 3 - from
  const margin = r.t + throwTime(r.at, to === 'home' ? HOME : B3, m) - (runTime(runnerSpeed, nBases) - RUN.lead)
  const attempt = clamp(sig((margin - RUN.attempt) / RUN.sAtt) + bias, 0, 1), safe = sig(margin / RUN.sSafe)
  return { go: attempt * safe, out: attempt * (1 - safe), who: r.who }
}

/** 뜬공이 잡힌 뒤 주자가 태그업으로 더 가는 확률. 잡은 지점(낙하 지점)에서 목표까지 송구 대 주자 */
export function tagUp(ball: Ball, catcher: Man, runnerSpeed: number, to: 'third' | 'home', bias = 0): number {
  const f = ball.flight0 ?? flightOf(ball.ev0 ?? ball.ev, ball.la, 1, 0), P = xy(ball.sa, f.range)
  const margin = throwTime(P, to === 'home' ? HOME : B3, catcher) - runTime(runnerSpeed, 1, RUN.tagAccel)
  return clamp(sig((margin - RUN.tagAttempt) / RUN.sAtt) * sig(margin / RUN.sSafe) + bias, 0, 0.99)
}

// ── 칸 정규화(타자의 2루타·3루타) ──
const TYPES: BattedBallType[] = ['GB', 'LD', 'FB', 'PU'], QUALITIES: Quality[] = ['weak', 'medium', 'hard', 'barrel']
const SAMPLES = 5000
/** 칸마다 물리 모델의 평균(안타 가중)과 지금 값(칸 확률 × 구역 배수) */
export function sampleExtra(samples = SAMPLES): Record<string, { x2: number; x3: number; t2: number; t3: number; kx: number; kt: number }> {
  const out: Record<string, { x2: number; x3: number; t2: number; t3: number; kx: number; kt: number }> = {}
  for (const t of TYPES) for (const q of QUALITIES) {
    const rng = createRng(0x2b7e + TYPES.indexOf(t) * 13 + QUALITIES.indexOf(q))
    let w = 0, wx = 0, wt2 = 0, wxt = 0, wx3 = 0, wt3 = 0
    for (let i = 0; i < samples; i++) {
      const zone = pickZone(t, pickDir(0.4, 0, rng), false, 50, rng), ball = drawBall(rng, t, q, zone, 50)
      ball.ev0 = ball.ev
      if (zone === 'C') continue
      if (ball.la >= 8) ball.flight0 = flightOf(ball.ev, ball.la, 1, 0)
      const wall = fenceAt(DEFAULT_PARK, ball.sa).dist
      if (canHomer(zone) && isHomer(ball, AVERAGE_DAY, DEFAULT_PARK)) continue
      const hit = 1 - outChance(ball, zone, AVG_MEN, 50, wall)!, e = batterExtra(ball, zone, AVG_MEN, 50, wall), zm = zoneMods(t, zone)
      w += hit; wx += hit * e.x2; wt2 += hit * HIT_TABLE[t][q].xbh * zm.xbh
      wxt += hit * e.x2; wx3 += hit * e.x2 * e.x3; wt3 += hit * e.x2 * HIT_TABLE[t][q].triple * zm.tri
    }
    out[`${t}${q}`] = { x2: wx / w, x3: wx3 / (wxt || 1), t2: wt2 / w, t3: wt3 / (wxt || 1), kx: wx > 0 ? wt2 / wx : 1, kt: wx3 > 0 ? wt3 / wx3 : 1 }
  }
  return out
}
export const EXTRA_K: Record<string, { kx: number; kt: number }> = Object.fromEntries(Object.entries(sampleExtra()).map(([k, v]) => [k, { kx: v.kx, kt: v.kt }]))

/** 안타가 장타(2루타 이상)일 확률과 그 가운데 3루타일 확률(칸 정규화 후). 포수 앞 구역은 null */
export function extraOdds(type: BattedBallType, quality: Quality, ball: Ball, zone: Zone, men: Men, batterSpeed: number, wall: number): { xbh: number; triple: number } | null {
  if (zone === 'C') return null
  const e = batterExtra(ball, zone, men, batterSpeed, wall), k = EXTRA_K[`${type}${quality}`]
  return { xbh: Math.min(1, e.x2 * k.kx * RUN.scaleX), triple: Math.min(0.5, e.x3 * k.kt * RUN.scaleT) }
}
