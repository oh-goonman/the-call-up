import type { World } from './world'

/**
 * 인기(0~100, 시작 20)가 주는 이득. 내 선수만 인기가 있다.
 * - 몸값: 시작값(20)을 넘는 만큼 시장 가치에 최대 +10%(인기 100). FA 제안·협상 한도·연장 조건이 시장 가치를 따른다.
 * - 구단 보호: 40을 넘는 만큼 프런트가 강등을 판단할 때 참는 폭에 최대 +3점(인기 100). 옵션이 없을 때의 DFA도 이 판단을 거친다.
 *   프런트가 나를 트레이드하려 할 때도 40을 넘는 만큼 최대 50% 확률로 그만둔다.
 */
export const POPULARITY = { start: 20, value: 0.1, from: 40, protect: 3, tradeShield: 0.5 }

const pop = (world: World) => world.me.popularity ?? POPULARITY.start

/** 내 시장 가치에 곱하는 인기 배수(1 이상) */
export const popularityValueMult = (world: World): number =>
  1 + POPULARITY.value * Math.max(0, pop(world) - POPULARITY.start) / (100 - POPULARITY.start)

/** 0~1: 보호가 시작되는 40을 넘은 정도 */
const shieldShare = (world: World): number => Math.max(0, pop(world) - POPULARITY.from) / (100 - POPULARITY.from)

/** 강등 판단에서 참는 폭에 더하는 점수 */
export const popularityProtect = (world: World): number => POPULARITY.protect * shieldShare(world)

/** 프런트가 나를 트레이드하려다 그만둘 확률 */
export const popularityTradeShield = (world: World): number => POPULARITY.tradeShield * shieldShare(world)

/** 하루 화면의 팬 반응 다섯 구간 이름. 표정은 신뢰와 같은 다섯 구간 SVG(trust-face.ts)를 쓴다 */
export const POPULARITY_BANDS = [
  { from: 80, label: '스타' },
  { from: 60, label: '인기' },
  { from: 40, label: '관심' },
  { from: 20, label: '조금 알려짐' },
  { from: 0, label: '무관심' },
] as const
export const popularityBand = (popularity: number) => POPULARITY_BANDS.find(b => popularity >= b.from) ?? POPULARITY_BANDS[POPULARITY_BANDS.length - 1]
