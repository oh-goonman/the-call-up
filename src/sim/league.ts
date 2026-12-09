import type { BattedBallType, Quality } from './types'

// 시작값. Task 9(리그 평균 맞추기)에서 실제 시뮬레이션 결과로 조정한다.
export const LEAGUE = {
  k: 0.22,
  bb: 0.085,
  hbp: 0.011,
  dist: { GB: 0.43, LD: 0.21, FB: 0.27, PU: 0.09 } as Record<BattedBallType, number>,
  quality: { weak: 0.35, medium: 0.35, hard: 0.22, barrel: 0.08 } as Record<Quality, number>,
}

export const RATING_BETA = 1.0

export type HitCell = { hit: number; xbh: number; triple: number; hr: number }
const c = (hit: number, xbh = 0, hr = 0): HitCell => ({ hit, xbh, triple: 0.05, hr })

export const HIT_TABLE: Record<BattedBallType, Record<Quality, HitCell>> = {
  GB: { weak: c(0.12, 0.02), medium: c(0.22, 0.05), hard: c(0.45, 0.1), barrel: c(0.55, 0.15) },
  LD: { weak: c(0.45, 0.15), medium: c(0.62, 0.25), hard: c(0.72, 0.35, 0.03), barrel: c(0.75, 0.45, 0.15) },
  FB: { weak: c(0.05, 0.1), medium: c(0.1, 0.3, 0.02), hard: c(0.15, 0.6, 0.15), barrel: c(0.2, 0.8, 0.55) },
  PU: { weak: c(0.02), medium: c(0.02), hard: c(0.03), barrel: c(0.03) },
}

export const PITCHES_BY_OUTCOME = { K: 4.8, BB: 5.7, HBP: 3.0, BIP: 3.4 }
