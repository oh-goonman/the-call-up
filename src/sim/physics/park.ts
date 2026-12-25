/**
 * 구장 판정(M3). 타구의 비행(공기 밀도·바람 반영)이 그 방향 담장의 거리와 높이를 넘는지 본다.
 */
import { fenceAt, MLB_PARKS, type ParkGeometry } from '../../data/parks-geometry'
import { KIND_OF, type Zone } from '../zones'
import { PARK_OUTLINES } from '../../data/parks-virtual'
import type { Weather } from '../weather'
import { airDensityRatio, clearsWall, flightOf, type Flight } from './flight'
import type { Ball } from './batted'

/** 날씨의 windOut(−1 역풍 … +1 순풍, 중견수 방향)이 최대일 때의 풍속(mph) */
export const WIND_MPH = 5
/** 구장이 정해지지 않은 경기(병행 옵션만 켠 시험 등)에 쓰는 표준형 구장 */
export const DEFAULT_PARK: ParkGeometry = { dist: [...PARK_OUTLINES.standard.dist], height: [...PARK_OUTLINES.standard.height], altitudeM: 50, azimuthDeg: 45, deepest: 402, highest: 8, wallBounce: 'normal' }

/** 날씨와 구장 고도에서 공기 밀도 비. 실내는 22°C */
export const airOf = (w: Weather, park: ParkGeometry): number => airDensityRatio(w.indoor ? 22 : w.tempC, park.altitudeM)
/** 바람의 세기와 부는 쪽(구장 기준 각도). 옛 날씨(windOut만 있음)는 중견수 방향으로만 부는 바람으로 본다 */
const windVec = (w: Weather): { mph: number; dir: number } =>
  w.indoor ? { mph: 0, dir: 45 } : w.windMph !== undefined ? { mph: w.windMph, dir: w.windDir ?? 45 } : { mph: Math.abs(w.windOut) * WIND_MPH, dir: w.windOut >= 0 ? 45 : 225 }
/** 타구 방향(좌우각)에 대한 바람의 진행 방향 성분(mph, +순풍) */
export const windAlong = (w: Weather, sa: number): number => { const v = windVec(w); return v.mph * Math.cos(((v.dir - sa) * Math.PI) / 180) }
/** 타구 방향에 대한 옆바람 성분(mph, +면 좌우각이 커지는 쪽, 즉 우익 쪽으로 민다) */
export const windCross = (w: Weather, sa: number): number => { const v = windVec(w); return v.mph * Math.sin(((v.dir - sa) * Math.PI) / 180) }
/** 옆바람에 밀린 낙하 지점의 좌우각과 밀린 거리(피트, +면 우익 쪽). 공중 타구만 */
export function driftOf(w: Weather, sa: number, f: Flight): { sa: number; ft: number } {
  const ft = f.drift * windCross(w, sa)
  return { sa: sa + (Math.atan2(ft, Math.max(1, f.range)) * 180) / Math.PI, ft }
}

export const flightIn = (b: Ball, w: Weather, park: ParkGeometry): Flight => flightOf(b.ev, b.la, airOf(w, park), windAlong(w, b.sa))
/** 담장을 넘어 홈런이 되는가 */
/** 이미 계산한 비행으로 담장 판정 */
export function homerOf(b: Ball, f: Flight, park: ParkGeometry): boolean {
  if (b.la < 8) return false
  const w = fenceAt(park, b.sa)
  return clearsWall(f, w.dist, w.height)
}
export function isHomer(b: Ball, w: Weather, park: ParkGeometry): boolean {
  if (b.la < 8) return false
  const f = fenceAt(park, b.sa)
  return clearsWall(flightIn(b, w, park), f.dist, f.height)
}

/** 타구 속도 1 mph가 홈런율을 움직이는 정도(로그 단위). 홈런이 줄어드는 쪽(배수 < 1)이 늘어나는 쪽보다 가파르다. 보정 시험이 정한다 */
export const CARRY_ELASTICITY = { down: 0.21, up: 0.18 }
/** 홈런 배수(공인구·레벨·장타 성향)를 타구 속도 가감(mph)으로 옮긴다 */
export const carryShift = (hrMult: number): number => Math.log(hrMult) / (hrMult < 1 ? CARRY_ELASTICITY.down : CARRY_ELASTICITY.up)

/** 담장에 닿을 수 있는 타구인가: 외야 구역에 떨어지는 타구만 홈런이 된다(내야 구역 타구는 비거리가 길어 보여도 내야에서 처리된다) */
export const canHomer = (zone: Zone): boolean => KIND_OF[zone].startsWith('of')
/** 내야 구역 타구가 처음 닿는 곳은 내야다. 기록하는 비거리가 그보다 길지 않게 한다(피트) */
export const INFIELD_DEPTH = 150
export const landingDist = (range: number, zone: Zone): number => Math.round(canHomer(zone) ? range : Math.min(range, INFIELD_DEPTH))

/** 기대 홈런 계산에 쓰는 평균 날씨(21°C, 무풍) */
export const AVERAGE_DAY: Weather = { tempC: 21, windOut: 0, rain: false, indoor: false }
const PARK_LIST = Object.values(MLB_PARKS)
/** 평균 날씨에서 구장별 공기 밀도(0.005 단위로 반올림해 같은 값끼리 묶는다) */
const PARK_RHO = PARK_LIST.map(p => Math.round(airDensityRatio(21, p.altitudeM) * 200) / 200)
const MIN_FENCE = Math.min(...PARK_LIST.flatMap(p => p.dist)) - 5
const MAX_RHO = Math.min(...PARK_LIST.map(p => airDensityRatio(21, p.altitudeM))) - 0.01   // 공기가 가장 옅은 구장(가장 멀리 간다)
/** 이 타구(실제 속도·발사각·좌우각)가 메이저 30개 구장 가운데 평균 날씨에서 담장을 넘는 비율. 타구의 질을 구장·날씨 운과 떼어 보는 기대 홈런이다 */
/** 같은 타구값(속도·발사각은 1 단위, 좌우각은 3° 단위로 묶음)은 같은 기대 홈런이다. 한 번 계산하면 담아 둔다 */
const XHR_CACHE = new Map<number, number>()
export function expectedHr(b: Ball, zone: Zone): number {
  if (!canHomer(zone) || b.la < 8 || b.ev < 75) return 0
  const ev = Math.round(b.ev), la = Math.round(b.la), sa = Math.round(b.sa / 3) * 3, key = (ev * 200 + la) * 100 + sa
  const hit = XHR_CACHE.get(key)
  if (hit !== undefined) return hit
  let v = 0
  // 가장 짧은 담장보다 못 가는 타구는 어느 구장에서도 홈런이 아니다(30곳을 다 계산하지 않는다)
  if (flightOf(ev, la, MAX_RHO, 0).range >= MIN_FENCE) {
    // 평균 날씨는 무풍이라 비행은 공기 밀도(구장 고도)에만 달렸다. 밀도가 같은 구장끼리 비행을 한 번만 계산한다
    const flights = new Map<number, Flight>()
    let n = 0
    for (let i = 0; i < PARK_LIST.length; i++) {
      const p = PARK_LIST[i], rho = PARK_RHO[i]
      let f = flights.get(rho)
      if (!f) flights.set(rho, f = flightOf(ev, la, rho, 0))
      const wall = fenceAt(p, sa)
      if (clearsWall(f, wall.dist, wall.height)) n++
    }
    v = n / PARK_LIST.length
  }
  XHR_CACHE.set(key, v)
  return v
}
/** 기존 기대 결과 [홈런, 1루타, 2루타, 3루타]의 홈런을 기대 홈런으로 바꾸고 나머지는 홈런이 아닌 몫에 같은 비율로 나눈다 */
export function withExpectedHr(x: [number, number, number, number], b: Ball, zone: Zone): [number, number, number, number] {
  const hr = expectedHr(b, zone), rest = 1 - x[0]
  const k = rest > 0 ? (1 - hr) / rest : 0
  return [hr, x[1] * k, x[2] * k, x[3] * k]
}
