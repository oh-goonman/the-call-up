import type { CareerStyle, World } from './world'

export type StyleMods = { exp: number; trainFatigue: number; recovery: number; injury: number; managerUp: number; coachUp: number; popUp: number; offer: number }

const NONE: StyleMods = { exp: 1, trainFatigue: 1, recovery: 1, injury: 1, managerUp: 1, coachUp: 1, popUp: 1, offer: 1 }

/** 4축: 타석이 아니라 커리어를 바꾼다. 내 선수만 가진다 */
export const CAREER_STYLES: Record<CareerStyle, { nameKo: string; originalKo: string; descKo: string } & Partial<StyleMods>> = {
  grinder: { nameKo: '훈련벌레', descKo: '누구보다 먼저 나와 늦게까지 훈련합니다', originalKo: '훈련 성장↑ · 피로와 부상↑', exp: 1.15, trainFatigue: 1.25, injury: 1.15 },
  care: { nameKo: '몸 관리형', descKo: '휴식과 컨디션을 꼼꼼히 챙깁니다', originalKo: '회복↑ 부상↓ · 훈련 성장↓', recovery: 1.25, injury: 0.8, exp: 0.9 },
  star: { nameKo: '스타 기질', descKo: '관중 앞에서 빛나는 것을 즐깁니다', originalKo: '인기·연봉 제안↑ · 감독 신뢰 덜 오름', popUp: 1.5, offer: 1.05, managerUp: 0.75 },
  leader: { nameKo: '팀 리더', descKo: '동료를 챙기고 더그아웃을 이끕니다', originalKo: '감독·코치 신뢰↑ · 인기 덜 오름', managerUp: 1.25, coachUp: 1.25, popUp: 0.75 },
}

export const styleMods = (world: World): StyleMods => ({ ...NONE, ...(world.me.careerStyle && CAREER_STYLES[world.me.careerStyle]) })

/** 훈련·휴식의 피로 변화. 크기를 반올림해 늘리고 줄이는 쪽이 같게 끊긴다 */
export function fatigueDelta(world: World, base: number): number {
  const m = styleMods(world)
  return Math.sign(base) * Math.round(Math.abs(base) * (base > 0 ? m.trainFatigue : m.recovery))
}

export function addPopularity(world: World, delta: number): void {
  const gained = delta > 0 ? delta * styleMods(world).popUp : delta // 화면에 안 보이는 값이라 반올림하지 않는다(+1에도 장단점이 남게)
  world.me.popularity = Math.min(100, Math.max(0, world.me.popularity + gained))
}
