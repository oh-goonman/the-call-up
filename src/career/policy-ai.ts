import type { Position } from '../sim/types'
import type { Rulings } from './meeting'
import type { World } from './world'

/** 구단의 현재 방침. 올해 낸 것이 유효하고, 겨울 회의 방침은 다음 시즌 첫 월간 회의까지 이어진다 */
export const activePolicy = (world: World, teamId: string): Rulings | undefined => { const p = world.policy?.[teamId]; return p && (p.year === world.year || (p.winter && p.year + 1 === world.year)) ? p.rulings : undefined }   // 겨울 방침은 다음 시즌 첫 월간 회의까지 이어진다
/** AI 구단에 방침 효과를 연결하는 스위치(리그 평균 측정용) */
export const AI_EFFECT = { on: true }

/** 재정 조정 방침: 예산에 곱한다(긴축 0.97, 증액 1.03). 내 구단과 AI 구단 모두 */
export function financeFactor(world: World, teamId: string): number {
  if (!AI_EFFECT.on && teamId !== world.me.teamId) return 1
  const p = activePolicy(world, teamId)?.finance.policy
  return p === 'tighten' ? 0.97 : p === 'expand' ? 1.03 : 1
}

/** 전력 보강·투타 불균형 방침: 그 포지션의 FA 영입 마진에 더한다(음수 = 적극적). AI 구단 */
export function boostMargin(world: World, teamId: string, pos: Position): number {
  if (!AI_EFFECT.on) return 0
  const r = activePolicy(world, teamId)
  if (!r) return 0
  let m = 0
  if (r.boost.state === 'need' && r.boost.arg === pos) m -= 0.3
  if (r.balance.policy === 'reinforce' && r.balance.arg === (pos === 'P' ? 'arms' : 'bats')) m -= 0.15
  return m
}

/** 윈나우·리빌딩 방침이 프런트 성향 전환에 얹는 압력: 어느 성향 쪽으로 기우는지 */
export function shiftLean(world: World, teamId: string): 'winNow' | 'rebuild' | null {
  if (!AI_EFFECT.on) return null
  const r = activePolicy(world, teamId)
  return r?.winNow.state === 'on' ? 'winNow' : r?.rebuild.state === 'on' ? 'rebuild' : null
}
