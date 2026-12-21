import type { BattedBallType, Quality } from './types'

// 시작값. Task 9(리그 평균 맞추기)에서 실제 시뮬레이션 결과로 조정한다.
export const LEAGUE = {
  k: 0.222,
  bb: 0.085,
  hbp: 0.011,
  dist: { GB: 0.43, LD: 0.21, FB: 0.27, PU: 0.09 } as Record<BattedBallType, number>,
  quality: { weak: 0.35, medium: 0.35, hard: 0.22, barrel: 0.08 } as Record<Quality, number>,
}

export const RATING_BETA = 1.3

export type HitCell = { hit: number; xbh: number; triple: number; hr: number }
/** 시즌 전체 측정에서 2루타가 현실보다 14%, 3루타가 40% 적어서 장타 비율을 올린 값(시즌 측정으로 맞췄다) */
const XBH_SCALE = 1.24
const c = (hit: number, xbh = 0, hr = 0): HitCell => ({ hit, xbh: Math.min(0.95, xbh * XBH_SCALE), triple: 0.08, hr })

export const HIT_TABLE: Record<BattedBallType, Record<Quality, HitCell>> = {
  GB: { weak: c(0.13, 0.02), medium: c(0.24, 0.08), hard: c(0.45, 0.15), barrel: c(0.55, 0.2) },
  LD: { weak: c(0.52, 0.15), medium: c(0.7, 0.3), hard: c(0.78, 0.45, 0.05), barrel: c(0.8, 0.55, 0.25) },
  FB: { weak: c(0.06, 0.1), medium: c(0.13, 0.4, 0.04), hard: c(0.2, 0.6, 0.29), barrel: c(0.25, 0.8, 0.85) },
  PU: { weak: c(0.02), medium: c(0.02), hard: c(0.03), barrel: c(0.03) },
}

export const PITCHES_BY_OUTCOME = { K: 4.8, BB: 5.7, HBP: 3.0, BIP: 3.4 }
