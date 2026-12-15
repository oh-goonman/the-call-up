import { combineEnv, NEUTRAL, type Env } from '../sim/env'
import { createRng, hashSeed, normal } from '../sim/rng'
import { PARK_ENV } from '../data/parks'
import type { Level } from '../data/teams'

const E = (e: Partial<Env>): Env => ({ ...NEUTRAL, ...e })

/** 레벨별 환경. 실제 2024 레벨별 통계(삼진·볼넷·홈런·도루·득점)에 맞춰 시뮬레이션으로 조정한 값 */
export const LEVEL_ENV: Record<Level, Env> = {
  MLB: E({ wp: 0.94, k: 1.056, bb: 0.85, hr: 0.91, hit: 1.015, xbh: 0.875, sb: 1.07 }),
  AAA: E({ wp: 1.146, k: 1.06, bb: 1.11, hr: 0.99, hit: 1.065, xbh: 1.06, sb: 1.92, err: 1.4 }),
  AA: E({ wp: 1.4, k: 1.128, bb: 1.02, hr: 0.685, hit: 1.01, xbh: 0.89, sb: 2.28, err: 1.3 }),
  'A+': E({ wp: 1.485, k: 1.156, bb: 1.09, hr: 0.68, hit: 1.02, xbh: 0.94, sb: 2.6, err: 1.41 }),
  A: E({ wp: 1.7, k: 1.196, bb: 1.2, hr: 0.55, hit: 1.04, xbh: 0.94, sb: 2.62, err: 1.6 }),
  ROK: E({ wp: 3.51, k: 1.07, bb: 1.47, hr: 0.55, hit: 1.05, xbh: 1.15, sb: 4.3, err: 2.38 }),
}

/** 시즌 지수 x(±7%)에 곱하는 계수. x가 ±0.07이면 메이저 득점이 대략 ±7% 움직이게 시뮬레이션으로 맞췄다 */
export const SEASON = { sigma: 0.035, max: 0.07, k: -0.18, bb: 0.3, hr: 0.96, hit: 0.36, xbh: 0.36 }

/** 시즌 환경: 양수면 타고투저, 음수면 투고타저. 최근 3년 노이즈를 섞어 전년 흐름을 이어받고, 저장하지 않는다 */
let last: { seed: number; year: number; env: Env } | null = null // 하루 수백 경기가 같은 해를 쓴다
export function seasonEnv(seed: number, year: number): Env {
  if (last && last.seed === seed && last.year === year) return last.env
  const n = (y: number) => normal(createRng(hashSeed(seed, 'env', y)), 0, 1)
  const z = (0.6 * n(year) + 0.3 * n(year - 1) + 0.1 * n(year - 2)) / Math.sqrt(0.46) // 가중합의 분산을 1로 되돌린다
  const x = Math.max(-SEASON.max, Math.min(SEASON.max, z * SEASON.sigma))
  const env = E({ k: 1 + SEASON.k * x, bb: 1 + SEASON.bb * x, hr: 1 + SEASON.hr * x, hit: 1 + SEASON.hit * x, xbh: 1 + SEASON.xbh * x })
  last = { seed, year, env }
  return env
}

/** 한 경기의 환경: 레벨 × 시즌 × (메이저는 홈 구장) */
export const envFor = (seed: number, year: number, level: Level, home: string): Env =>
  combineEnv(LEVEL_ENV[level], seasonEnv(seed, year), level === 'MLB' ? PARK_ENV[home] : undefined)
