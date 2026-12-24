/**
 * 타구별 안타·장타 변조(설계: docs/design/physics-hit-surface.md).
 * 칸(종류, 질) 확률에 타구 속도·발사각·비거리에서 나오는 배수 m을 곱한다. m은 칸의 타구 분포에서 평균 1이 되게 정규화해 리그 평균을 지킨다.
 */
import type { BattedBallType, Quality } from '../types'
import { createRng } from '../rng'
import type { Zone } from '../zones'
import { drawBall, type Ball } from './batted'
import { canHomer } from './park'
import { flightOf } from './flight'

/** 변조 세기(안타, 장타). 0이면 변조 없음(칸 확률 그대로). 안타는 파워 상·하위 선수의 타율 폭이 옛 엔진과 같도록 낮췄다 */
export const GAMMA_HIT = 0.65, GAMMA_LONG = 1

const sig = (x: number) => 1 / (1 + Math.exp(-x))
/** 안타 곡면: 라인드라이브 구간에서 가장 높고, 팝업은 거의 0. 타구 속도가 오를수록 높아지다 포화한다 */
export const hitSurface = (ev: number, la: number): number =>
  (0.3 + 0.7 * Math.exp(-(((la - 14) / 11) ** 2))) * (0.05 + 0.95 * sig(-(la - 46) / 3)) * (0.25 + 0.75 * sig((ev - 80) / 8))
/** 장타 곡면: 외야로 멀리 날아갈수록 높다(비거리 피트) */
export const longSurface = (dist: number): number => 0.4 + 1.2 * sig((dist - 250) / 50)

const TYPES: BattedBallType[] = ['GB', 'LD', 'FB', 'PU'], QUALITIES: Quality[] = ['weak', 'medium', 'hard', 'barrel']
const SAMPLES = 12000
type Norm = { hit: number; long: number }
/** 칸마다 곡면의 평균(고정 시드 표본, 파워 50, 날씨 기준 22°C·해수면·무풍) */
const NORM: Record<string, Norm> = (() => {
  const out: Record<string, Norm> = {}
  for (const t of TYPES) for (const q of QUALITIES) {
    const rng = createRng(0x51ab + TYPES.indexOf(t) * 7 + QUALITIES.indexOf(q))
    let h = 0, l = 0, nl = 0
    for (let i = 0; i < SAMPLES; i++) {
      const b = drawBall(rng, t, q, 'CF', 50)
      h += hitSurface(b.ev, b.la) ** GAMMA_HIT
      if (b.la >= 8) { l += longSurface(flightOf(b.ev, b.la, 1, 0).range) ** GAMMA_LONG; nl++ }
    }
    out[`${t}${q}`] = { hit: h / SAMPLES, long: nl ? l / nl : 1 }
  }
  return out
})()

/** 안타 확률에 곱하는 배수(칸 평균 1). 속도는 환경 가감 전의 원래 값(ev0)을 쓴다 */
export const hitMod = (t: BattedBallType, q: Quality, b: Ball): number => (hitSurface(b.ev0 ?? b.ev, b.la) ** GAMMA_HIT) / NORM[`${t}${q}`].hit
/** 안타가 장타(2·3루타)일 확률에 곱하는 배수. 외야 구역의 공중 타구만, 나머지는 1 */
export function longMod(t: BattedBallType, q: Quality, zone: Zone, b: Ball): number {
  const d = b.range0 ?? b.dist
  if (!d || b.la < 8 || !canHomer(zone)) return 1
  return (longSurface(d) ** GAMMA_LONG) / NORM[`${t}${q}`].long
}
