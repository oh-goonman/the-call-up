/**
 * 타구별 장타 변조(설계: docs/design/physics-hit-surface.md). 안타 여부는 수비 물리(field.ts)가 정한다.
 * 칸(종류, 질)의 장타 확률에 비거리에서 나오는 배수를 곱한다. 배수는 칸의 타구 분포에서 평균 1이 되게 정규화해 리그 평균을 지킨다.
 */
import type { BattedBallType, Quality } from '../types'
import { createRng } from '../rng'
import type { Zone } from '../zones'
import { drawBall, type Ball } from './batted'
import { canHomer } from './park'
import { flightOf } from './flight'

/** 장타 변조 세기. 0이면 변조 없음(칸 확률 그대로) */
export const GAMMA_LONG = 1

const sig = (x: number) => 1 / (1 + Math.exp(-x))
/** 장타 곡면: 외야로 멀리 날아갈수록 높다(비거리 피트) */
export const longSurface = (dist: number): number => 0.4 + 1.2 * sig((dist - 250) / 50)

const TYPES: BattedBallType[] = ['GB', 'LD', 'FB', 'PU'], QUALITIES: Quality[] = ['weak', 'medium', 'hard', 'barrel']
const SAMPLES = 12000
/** 칸마다 곡면의 평균(고정 시드 표본, 파워 50, 날씨 기준 22°C·해수면·무풍). 비거리 8° 이상 공중 타구만 */
const NORM: Record<string, number> = (() => {
  const out: Record<string, number> = {}
  for (const t of TYPES) for (const q of QUALITIES) {
    const rng = createRng(0x51ab + TYPES.indexOf(t) * 7 + QUALITIES.indexOf(q))
    let l = 0, nl = 0
    for (let i = 0; i < SAMPLES; i++) {
      const b = drawBall(rng, t, q, 'CF', 50)
      if (b.la >= 8) { l += longSurface(flightOf(b.ev, b.la, 1, 0).range) ** GAMMA_LONG; nl++ }
    }
    out[`${t}${q}`] = nl ? l / nl : 1
  }
  return out
})()

/** 안타가 장타(2·3루타)일 확률에 곱하는 배수(칸 평균 1). 외야 구역의 공중 타구만, 나머지는 1 */
export function longMod(t: BattedBallType, q: Quality, zone: Zone, b: Ball): number {
  const d = b.range0 ?? b.dist
  if (!d || b.la < 8 || !canHomer(zone)) return 1
  return (longSurface(d) ** GAMMA_LONG) / NORM[`${t}${q}`]
}
