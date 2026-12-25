import { createRng, hashSeed } from '../sim/rng'
import type { Level } from './teams'
import { parkNameOf } from './ballparks'
import { MLB_PARKS, type ParkGeometry } from './parks-geometry'

/**
 * 마이너 구장의 윤곽. 이름은 실제 구장이지만 윤곽은 아래 여덟 유형 중 하나를 쓰는 가상 데이터다.
 * 유형은 실제 마이너 구장을 조사해 구단·레벨마다 정해 둔 것이고(MINOR_PARK_TYPE), 같은 구장을 쓰는 곳은 같은 유형이다.
 * 거리는 메이저 30개 구장의 일곱 지점 평균(332, 355, 384, 403, 385, 353, 328)과 분포를 기준으로 만들었다.
 */
export type ParkType = 'standard' | 'hitter' | 'pitcher' | 'leftShort' | 'rightShort' | 'deepCenter' | 'highWall' | 'asymmetric'
export const PARK_TYPE_KO: Record<ParkType, string> = {
  standard: '표준형', hitter: '타자 친화형', pitcher: '투수 친화형', leftShort: '좌측 단축형', rightShort: '우측 단축형', deepCenter: '중앙 확장형', highWall: '고담장형', asymmetric: '비대칭형',
}
type Outline = { dist: number[]; height: number[] }
const flat = (h: number): number[] => [h, h, h, h, h, h, h]
/** 유형별 윤곽(좌측 파울 라인 0°에서 우측 파울 라인 90°까지 15° 간격 7점, 피트). 비대칭형은 왼쪽이 짧은 쪽이고 구장 이름에 따라 좌우를 뒤집는다 */
export const PARK_OUTLINES: Record<ParkType, Outline> = {
  standard: { dist: [332, 355, 384, 402, 385, 353, 328], height: flat(8) },
  hitter: { dist: [318, 341, 370, 390, 372, 340, 315], height: flat(8) },
  pitcher: { dist: [346, 369, 398, 416, 399, 367, 342], height: flat(10) },
  leftShort: { dist: [305, 330, 368, 400, 385, 353, 328], height: flat(8) },
  rightShort: { dist: [332, 355, 384, 402, 380, 340, 303], height: flat(8) },
  deepCenter: { dist: [332, 358, 392, 425, 392, 358, 328], height: flat(8) },
  highWall: { dist: [332, 355, 384, 402, 385, 353, 328], height: flat(20) },
  asymmetric: { dist: [310, 335, 365, 395, 395, 372, 345], height: flat(8) },
}

/** 마이너 구장 유형(구단 → 레벨). SF AAA는 같은 구장(Sutter Health Park)을 쓰는 애슬레틱스의 메이저 구장 데이터를 그대로 쓴다('ATH') */
export const MINOR_PARK_TYPE: Record<string, Record<Exclude<Level, 'MLB'>, ParkType | 'ATH'>> = {
  NYY: { AAA: 'standard', AA: 'standard', 'A+': 'pitcher', A: 'rightShort', ROK: 'standard' },
  BOS: { AAA: 'asymmetric', AA: 'highWall', 'A+': 'highWall', A: 'standard', ROK: 'highWall' },
  BAL: { AAA: 'standard', AA: 'deepCenter', 'A+': 'standard', A: 'hitter', ROK: 'standard' },
  TOR: { AAA: 'standard', AA: 'asymmetric', 'A+': 'deepCenter', A: 'standard', ROK: 'standard' },
  TB: { AAA: 'highWall', AA: 'standard', 'A+': 'hitter', A: 'pitcher', ROK: 'standard' },
  CWS: { AAA: 'leftShort', AA: 'pitcher', 'A+': 'leftShort', A: 'standard', ROK: 'standard' },
  CLE: { AAA: 'asymmetric', AA: 'standard', 'A+': 'standard', A: 'deepCenter', ROK: 'standard' },
  DET: { AAA: 'standard', AA: 'leftShort', 'A+': 'pitcher', A: 'standard', ROK: 'standard' },
  KC: { AAA: 'standard', AA: 'standard', 'A+': 'asymmetric', A: 'rightShort', ROK: 'standard' },
  MIN: { AAA: 'standard', AA: 'hitter', 'A+': 'standard', A: 'standard', ROK: 'standard' },
  HOU: { AAA: 'standard', AA: 'asymmetric', 'A+': 'deepCenter', A: 'standard', ROK: 'standard' },
  LAA: { AAA: 'hitter', AA: 'standard', 'A+': 'pitcher', A: 'deepCenter', ROK: 'standard' },
  ATH: { AAA: 'hitter', AA: 'hitter', 'A+': 'standard', A: 'standard', ROK: 'standard' },
  SEA: { AAA: 'pitcher', AA: 'rightShort', 'A+': 'standard', A: 'hitter', ROK: 'standard' },
  TEX: { AAA: 'standard', AA: 'standard', 'A+': 'hitter', A: 'asymmetric', ROK: 'standard' },
  ATL: { AAA: 'standard', AA: 'standard', 'A+': 'standard', A: 'pitcher', ROK: 'standard' },
  MIA: { AAA: 'standard', AA: 'rightShort', 'A+': 'standard', A: 'standard', ROK: 'standard' },
  NYM: { AAA: 'standard', AA: 'standard', 'A+': 'pitcher', A: 'standard', ROK: 'standard' },
  PHI: { AAA: 'asymmetric', AA: 'standard', 'A+': 'hitter', A: 'standard', ROK: 'standard' },
  WSH: { AAA: 'standard', AA: 'asymmetric', 'A+': 'deepCenter', A: 'standard', ROK: 'standard' },
  CHC: { AAA: 'standard', AA: 'standard', 'A+': 'asymmetric', A: 'pitcher', ROK: 'standard' },
  CIN: { AAA: 'rightShort', AA: 'hitter', 'A+': 'standard', A: 'leftShort', ROK: 'standard' },
  MIL: { AAA: 'hitter', AA: 'pitcher', 'A+': 'standard', A: 'standard', ROK: 'standard' },
  PIT: { AAA: 'pitcher', AA: 'asymmetric', 'A+': 'standard', A: 'standard', ROK: 'standard' },
  STL: { AAA: 'highWall', AA: 'hitter', 'A+': 'standard', A: 'standard', ROK: 'standard' },
  ARI: { AAA: 'hitter', AA: 'hitter', 'A+': 'standard', A: 'standard', ROK: 'standard' },
  COL: { AAA: 'hitter', AA: 'asymmetric', 'A+': 'deepCenter', A: 'hitter', ROK: 'standard' },
  LAD: { AAA: 'hitter', AA: 'leftShort', 'A+': 'pitcher', A: 'standard', ROK: 'standard' },
  SD: { AAA: 'hitter', AA: 'pitcher', 'A+': 'standard', A: 'deepCenter', ROK: 'standard' },
  SF: { AAA: 'ATH', AA: 'standard', 'A+': 'pitcher', A: 'standard', ROK: 'standard' },
}

/** 구단·레벨의 홈 구장 윤곽. 메이저는 실제 데이터, 마이너는 가상 유형(고도는 해수면 근처, 방위는 구장 이름에서 결정) */
export function parkGeometryOf(teamId: string, level: Level): ParkGeometry {
  if (level === 'MLB') return MLB_PARKS[teamId]
  const type = MINOR_PARK_TYPE[teamId][level]
  if (type === 'ATH') return MLB_PARKS.ATH
  const name = parkNameOf(teamId, level), r = createRng(hashSeed(0, 'park', name))
  const flip = type === 'asymmetric' && r.next() < 0.5, o = PARK_OUTLINES[type]
  const az = [0, 22.5, 45, 67.5, 90, 112.5, 135, 157.5][Math.floor(r.next() * 8)]   // 메이저 구장에 흔한 방위(북~남남동)
  return { dist: flip ? [...o.dist].reverse() : [...o.dist], height: [...o.height], altitudeM: 50, azimuthDeg: az, deepest: Math.max(...o.dist), highest: Math.max(...o.height), wallBounce: type === 'highWall' ? 'high' : 'normal' }
}

/** 그 구장이 어느 유형인가(메이저는 null) */
export const parkTypeOf = (teamId: string, level: Level): ParkType | null => {
  if (level === 'MLB') return null
  const t = MINOR_PARK_TYPE[teamId][level]
  return t === 'ATH' ? null : t
}
