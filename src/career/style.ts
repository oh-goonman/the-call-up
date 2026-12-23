import { createRng, hashSeed } from '../sim/rng'
import type { CareerStyle, World } from './world'

/** 감(타격감·투구감)의 움직임에 곱하는 값. 없는 값은 1 */
export type MentalMods = { gain: number; gainUp: number; slump: number; rest: number; press: number; pressRate?: number; bigGame?: true }
const NONE: MentalMods = { gain: 1, gainUp: 1, slump: 1, rest: 1, press: 1 }
/** 큰경기형이 큰 경기에서 받는 능력치 가산 */
export const BIG_GAME_BOOST = 3

/** 4축 멘탈: 타석이 아니라 감의 흐름을 바꾼다. 내 선수만 가진다.
 *  gain: 감이 오르내리는 폭, gainUp: 오를 때만, slump: 슬럼프가 식는 속도(지수), rest: 부진 중 휴식의 회복(지수) */
export const MENTAL_STYLES: Record<CareerStyle, { nameKo: string; originalKo: string; descKo: string } & Partial<MentalMods>> = {
  steady: { nameKo: '꾸준형', descKo: '감이 크게 오르내리지 않습니다', originalKo: '자신감의 변동↓ · 잘 풀릴 때도 덜 오름 · 부담감↓', gain: 0.6, press: 0.8 },
  streaky: { nameKo: '기복형', descKo: '잘 풀리면 크게 오르고, 안 풀리면 깊이 처집니다', originalKo: '자신감의 변동↑ · 슬럼프도 깊음 · 부담감↑', gain: 1.4, press: 1.3 },
  rebound: { nameKo: '회복형', descKo: '슬럼프에서 빨리 털고 일어납니다', originalKo: '슬럼프 회복↑ · 잘 풀릴 때 덜 오름 · 부담감이 빨리 풀림', gainUp: 0.9, slump: 1.5, rest: 2, pressRate: 1.6 },
  bigGame: { nameKo: '큰경기형', descKo: '중요한 순간일수록 집중력이 날카로워집니다', originalKo: '포스트시즌·순위 경쟁·개막전·홈 최종전·국가대표전에서 능력치 +3 · 평소 잘 풀릴 때 덜 오름', gainUp: 0.9, bigGame: true },
}

/** AI 선수의 멘탈: 선수 id에서 정한다(꾸준 35%, 기복 20%, 회복 25%, 큰경기 20%). 생성 난수 흐름을 건드리지 않는다 */
export const aiMentalStyle = (id: string): CareerStyle => {
  const u = createRng(hashSeed(0, 'mental', id)).next()
  return u < 0.35 ? 'steady' : u < 0.55 ? 'streaky' : u < 0.80 ? 'rebound' : 'bigGame'
}
const MENTAL_CACHE = new Map<string, MentalMods>()
/** 그 선수의 멘탈 보정. 내 선수는 고른 값, AI 선수는 id에서 정한 값. 옛 저장의 없어진 값은 보정 없음 */
export const mentalOf = (world: World, id: string): MentalMods => {
  if (id !== world.me.playerId) {
    let m = MENTAL_CACHE.get(id)
    if (!m) { m = { ...NONE, ...MENTAL_STYLES[aiMentalStyle(id)] }; MENTAL_CACHE.set(id, m) }
    return m
  }
  const s = world.me.careerStyle
  return s && Object.prototype.hasOwnProperty.call(MENTAL_STYLES, s) ? { ...NONE, ...MENTAL_STYLES[s] } : NONE
}

export function addPopularity(world: World, delta: number): void {
  world.me.popularity = Math.min(100, Math.max(0, world.me.popularity + delta)) // 화면에 안 보이는 값이라 반올림하지 않는다
}
