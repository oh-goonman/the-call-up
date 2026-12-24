/**
 * 구장 판정(M3). 타구의 비행(공기 밀도·바람 반영)이 그 방향 담장의 거리와 높이를 넘는지 본다.
 */
import { fenceAt, type ParkGeometry } from '../../data/parks-geometry'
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
/** 타구 방향(좌우각)에 대한 바람의 진행 방향 성분(mph, +순풍). 풍향은 중견수 방향(45°) 기준이고 옆으로 갈수록 줄어든다 */
export const windAlong = (w: Weather, sa: number): number => (w.indoor ? 0 : w.windOut * WIND_MPH * Math.cos(((sa - 45) * Math.PI) / 180))

export const flightIn = (b: Ball, w: Weather, park: ParkGeometry): Flight => flightOf(b.ev, b.la, airOf(w, park), windAlong(w, b.sa))
/** 담장을 넘어 홈런이 되는가 */
export function isHomer(b: Ball, w: Weather, park: ParkGeometry): boolean {
  if (b.la < 8) return false
  const f = fenceAt(park, b.sa)
  return clearsWall(flightIn(b, w, park), f.dist, f.height)
}

/** 홈런 배수 1이 되도록 타구 속도 1 mph가 홈런율을 움직이는 정도(로그 단위)를 환산한 값. 보정 시험이 정한다 */
export const CARRY_ELASTICITY = 0.155
/** 홈런 배수(공인구·레벨·장타 성향)를 타구 속도 가감(mph)으로 옮긴다 */
export const carryShift = (hrMult: number): number => Math.log(hrMult) / CARRY_ELASTICITY
