/**
 * 맞은 공의 결과(3단계): 타구값(속도·발사각·좌우각)에서 비행, 파울, 홈런, 떨어지는 구역, 수비, 장타를 물리로 정한다.
 * 표에 맞추는 배수(FIELD_K·EXTRA_K)는 쓰지 않는다.
 */
import { fenceAt, type ParkGeometry } from '../../data/parks-geometry'
import type { Rng } from '../rng'
import type { Legs } from '../body'
import type { Weather } from '../weather'
import type { BattedBallType, Quality } from '../types'
import type { Zone } from '../zones'
import type { Ball } from './batted'
import { AVG_MAN, groundPlay, outChance, type Men } from './field'
import { batterExtra } from './running'
import { driftOf, flightIn, homerOf, landingDist } from './park'
import type { Flight } from './flight'

export type Play = { outcome: '1B' | '2B' | '3B' | 'HR' | 'OUT'; bbType: BattedBallType; quality: Quality; zone: Zone; ball: Ball }

const bbTypeOf = (la: number): BattedBallType => (la < 8 ? 'GB' : la < 25 ? 'LD' : la < 50 ? 'FB' : 'PU')
const qualityOf = (ev: number): Quality => (ev >= 98 ? 'barrel' : ev >= 95 ? 'hard' : ev >= 85 ? 'medium' : 'weak')
const INFIELD: [number, Zone][] = [[6, 'L3'], [19, '3B'], [29, 'G36'], [39, 'SS'], [51, 'GM'], [61, '2B'], [71, 'G12'], [83, '1B'], [91, 'L1']]
const OUTFIELD: [number, Zone][] = [[11, 'LFL'], [28, 'LF'], [40, 'LC'], [50, 'CF'], [62, 'RC'], [79, 'RF'], [91, 'RFL']]
const zoneAt = (list: [number, Zone][], sa: number): Zone => (list.find(([hi]) => sa < hi) ?? list[list.length - 1])[1]

/** 비행 표는 순수한 역회전이라 실제보다 더 뻗는다. spin은 늘, side는 가운데에서 벗어난 만큼(옆회전) 덜 뻗는 타구 속도 몫 */
export const CARRY = { spin: 0.02, side: 0.06 }
const fly = (b: Ball, w: Weather, park: ParkGeometry): Flight => flightIn({ ...b, ev: b.ev * (1 - CARRY.spin - (CARRY.side * Math.abs(b.sa - 45)) / 45) }, w, park)

/** 파울이면 null */
export function play(ev: number, la: number, sa: number, weather: Weather, park: ParkGeometry, men: Men, speed: number, legs: Legs, rng: Rng): Play | null {
  // 거의 곧장 뒤로 뜨거나 발 앞에 박히는 공은 파울이다
  if (la >= 75 || la <= -50) return null
  const ball: Ball = { ev: Math.round(ev * 10) / 10, la: Math.round(la * 10) / 10, sa }
  let f = la >= 8 ? fly(ball, weather, park) : null
  if (f) { const d = driftOf(weather, ball.sa, f); if (Math.abs(d.ft) >= 0.5) { ball.sa = d.sa; ball.drift = Math.round(d.ft); f = fly(ball, weather, park) } }
  if (ball.sa < 0 || ball.sa > 90) return null
  ball.sa = Math.round(ball.sa * 10) / 10
  ball.ev0 = ball.ev
  if (f) { Object.defineProperty(ball, 'flight0', { value: f, enumerable: false, writable: true }); ball.range0 = f.range }
  const bbType = bbTypeOf(ball.la), quality = qualityOf(ball.ev), wall = fenceAt(park, ball.sa).dist
  const done = (outcome: Play['outcome'], zone: Zone): Play => {
    if (f) ball.dist = landingDist(f.range, zone)
    return { outcome, bbType, quality, zone, ball }
  }
  if (f && homerOf(ball, f, park)) return done('HR', zoneAt(OUTFIELD, ball.sa))

  // 아웃 판정. 내야를 넘어가는 낮은 공은 먼저 내야수가 가로챌 수 있는지 보고, 못 잡으면 외야수가 낙하 지점을 쫓는다
  let zone: Zone
  if (!f) {
    zone = ball.ev < 55 ? 'C' : zoneAt(INFIELD, ball.sa)
    const out = zone === 'C' ? groundPlay(men.C ?? AVG_MAN, [0, 0], ball, speed, legs).out : outChance(ball, zone, men, speed, wall, park, legs)!
    if (rng.next() < out) return done('OUT', zone)
  } else if (f.range <= 165) {
    zone = zoneAt(INFIELD, ball.sa)
    if (rng.next() < outChance(ball, zone, men, speed, wall, park, legs)!) return done('OUT', zone)
  } else {
    const near = zoneAt(INFIELD, ball.sa)
    if (f.height(125) <= 15 && rng.next() < outChance(ball, near, men, speed, wall, park, legs)!) return done('OUT', near)
    zone = zoneAt(OUTFIELD, ball.sa)
    if (rng.next() < outChance(ball, zone, men, speed, wall, park, legs)!) return done('OUT', zone)
  }
  if (zone === 'C') return done('1B', zone)
  const e = batterExtra(ball, zone, men, speed, wall, park.wallBounce, park, legs)
  if (rng.next() >= e.x2) return done('1B', zone)
  return done(rng.next() < e.x3 ? '3B' : '2B', zone)
}
