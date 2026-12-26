import { coachOf, type Era, type Intensity } from './staff'
import type { Rating, World } from './world'

/**
 * 코치 성향이 내 선수의 훈련에 주는 효과. 보너스만 있고 다른 쪽을 깎지 않는다.
 * AI 선수의 성장은 훈련 경험치가 아니라 나이 곡선이라 리그 평균은 움직이지 않는다.
 */
export const COACH_FX = {
  intensityExp: { hard: 0.08, normal: 0.04, soft: 0 } as Record<Intensity, number>,   // 훈련 경험치 보너스
  intensityRisk: { hard: 1.25, normal: 1, soft: 0.8 } as Record<Intensity, number>,   // 훈련 중 부상 확률 배수
  method: 0.1,                                                                        // 지도 방식에 맞는 능력치군 보너스
  focus: 0.08,                                                                        // 육성 철학이 향한 연령대 보너스
  youthAge: 25, veteranAge: 30,
  fatigueShift: { hard: 10, normal: 0, soft: -10 } as Record<Intensity, number>,      // 코치가 피로를 보는 기준 이동(의견)
}

/** 지도 방식별로 보너스를 받는 능력치: 분석형은 선구안·컨택·제구·커맨드, 전문형은 파워·구위·무브먼트, 고전형은 수비·주력·송구·체력 */
const MATCH: Record<Era, Rating[]> = {
  analytic: ['eye', 'contact', 'control', 'command'],
  specialist: ['power', 'stuff', 'movement'],
  classic: ['fielding', 'speed', 'arm', 'stamina'],
}

/** 이 능력치의 훈련 경험치에 곱하는 값(1 이상) */
export function trainMult(world: World, rating: Rating): number {
  const { style } = coachOf(world, world.me.teamId), p = world.players[world.me.playerId]
  const era = p.position === 'P' ? style.pitching : style.hitting
  const focus = style.focus === 'youth' && p.age <= COACH_FX.youthAge ? COACH_FX.focus : style.focus === 'veteran' && p.age >= COACH_FX.veteranAge ? COACH_FX.focus : 0
  return 1 + COACH_FX.intensityExp[style.intensity] + (MATCH[era].includes(rating) ? COACH_FX.method : 0) + focus
}

/** 훈련 중 부상 확률에 곱하는 값 */
export const trainRisk = (world: World): number => COACH_FX.intensityRisk[coachOf(world, world.me.teamId).style.intensity]
/** 코치가 피로를 판단하는 기준의 이동(강훈련은 더 참고, 유연은 일찍 걱정한다) */
export const fatigueShift = (world: World): number => COACH_FX.fatigueShift[coachOf(world, world.me.teamId).style.intensity]
