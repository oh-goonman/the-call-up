/**
 * 타구 생성(M2). 타구의 종류·질·구역은 기존 범주 추첨이 정하고(능력치·스타일·투구 효과가 모두 거기 들어 있다),
 * 여기서는 그 범주에 어울리는 연속값(타구 속도, 발사각, 좌우각)을 범주 안에서 뽑는다.
 * 경기의 난수 흐름을 건드리지 않도록 호출하는 쪽이 따로 만든 난수를 넘긴다.
 */
import { clamp } from '../../util'
import { normal, type Rng } from '../rng'
import type { BattedBallType, Quality } from '../types'
import type { Zone } from '../zones'

/** 타구 속도(mph), 발사각(도, 위가 +), 좌우각(도, 좌측 파울 라인 0° … 우측 파울 라인 90°, 구장 담장 각도와 같은 기준) */
export type Ball = { ev: number; la: number; sa: number }

/** 질별 타구 속도 분포(평균, 표준편차, 하한, 상한) */
const EV_BAND: Record<Quality, { mean: number; sd: number; lo: number; hi: number }> = {
  weak: { mean: 68, sd: 8, lo: 40, hi: 80 },
  medium: { mean: 86, sd: 5.5, lo: 74, hi: 95 },
  hard: { mean: 98, sd: 3.5, lo: 91, hi: 106 },
  barrel: { mean: 105, sd: 4, lo: 98, hi: 121 },
}
/** 종류별 발사각 분포. 땅볼은 땅으로 박히는 쪽(음수), 팝업은 높게 뜬다 */
const LA_BAND: Record<BattedBallType, { mean: number; sd: number; lo: number; hi: number }> = {
  GB: { mean: -8, sd: 9, lo: -45, hi: 8 },
  LD: { mean: 16, sd: 4.5, lo: 8, hi: 25 },
  FB: { mean: 33, sd: 6, lo: 25, hi: 50 },
  PU: { mean: 62, sd: 7, lo: 50, hi: 88 },
}
/** 종류별 타구 속도 가감(팝업은 맞힌 힘이 약하고 라인드라이브는 강하다) */
const EV_TYPE: Record<BattedBallType, number> = { GB: 0, LD: 2, FB: 0, PU: -6 }

/** 구역 중심 방향(좌우각). 좌타자의 구역은 이미 거울로 뒤집혀 있으므로 구역 이름만으로 정해진다 */
export const ZONE_ANGLE: Record<Zone, number> = {
  L3: 3, '3B': 14, G36: 24, SS: 33, GM: 45, '2B': 57, G12: 66, '1B': 76, L1: 87, C: 45,
  LFL: 5, LF: 22, LC: 35, CF: 45, RC: 55, RF: 68, RFL: 85,
}
/** 구역 폭의 절반 가까이(좌우각 표준편차) */
const ZONE_SD: Record<Zone, number> = {
  L3: 2, '3B': 4, G36: 3.5, SS: 3.5, GM: 3.5, '2B': 3.5, G12: 3.5, '1B': 4, L1: 2, C: 6,
  LFL: 2.5, LF: 6, LC: 4.5, CF: 6, RC: 4.5, RF: 6, RFL: 2.5,
}

const trunc = (rng: Rng, mean: number, sd: number, lo: number, hi: number): number => clamp(normal(rng, mean, sd), lo, hi)

/**
 * 한 타구의 연속값을 뽑는다. power는 타자 파워(보정 후)이고 속도를 위로 조금 민다.
 * hr이면 담장을 넘길 만한 강한 뜬공 쪽으로 조건을 건다(M3에서 비행으로 다시 판정한다).
 */
export function drawBall(rng: Rng, type: BattedBallType, quality: Quality, zone: Zone, power: number, hr = false): Ball {
  const e = EV_BAND[quality], l = LA_BAND[type]
  const shift = clamp((power - 50) * 0.06, -3, 3) + EV_TYPE[type]
  let ev = trunc(rng, e.mean + shift, e.sd, e.lo + Math.min(0, EV_TYPE[type]), e.hi + Math.max(0, shift))
  let la = trunc(rng, l.mean, l.sd, l.lo, l.hi)
  if (hr) { ev = Math.max(ev, 95 + rng.next() * 6); la = clamp(la, 22, 38) }
  const sa = trunc(rng, ZONE_ANGLE[zone], ZONE_SD[zone], 0, 90)
  return { ev: Math.round(ev * 10) / 10, la: Math.round(la * 10) / 10, sa: Math.round(sa * 10) / 10 }
}
