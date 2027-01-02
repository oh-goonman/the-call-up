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
