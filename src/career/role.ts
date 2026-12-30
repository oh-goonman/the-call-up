import type { Level } from '../data/teams'
import type { Goal } from './goal'
import type { World } from './world'

/** 감독이 정한 팀 안의 신분. 출전 방식(lineup)에 계속 적용된다 */
export type Role = 'core' | 'ready' | 'prospect' | 'specialist'
export type Plan = 'play' | 'develop' | 'convert' | 'rebuild'
/** day·trend·standing: 마지막 면담의 날짜와 그때의 흐름(호조 1, 부진 −1)·자리(더 나은 경쟁자가 있으면 1). mid: 올 시즌 중 재평가로 바뀐 횟수 */
export type RoleState = { role: Role; plan: Plan; teamId: string; level: Level; year: number; day?: number; trend?: number; standing?: number; mid?: number }
/** 시즌 중 재평가를 한 까닭 */
export type Why = 'half' | 'hot' | 'cold' | 'calm' | 'open' | 'crowded' | 'usage'

export const ROLE_NAME: Record<Role, string> = { core: '전력 핵심', ready: '즉시전력감', prospect: '유망주', specialist: '백업 요원' }
export const PLAN_NAME: Record<Plan, string> = { play: '실전 투입', develop: '장기 육성', convert: '진로 재설계', rebuild: '재정비' }

/** 지금 팀·레벨에서 받은 방침만 유효하다 */
export function activeRole(world: World): RoleState | null {
  const { me } = world
  return me.role && me.role.teamId === me.teamId && me.role.level === me.level ? me.role : null
}

/** 화면에 보이는 방침. 면담을 확인하기 전에는 감추지만 기용에는 이미 적용한다 */
export function shownRole(world: World): (RoleState & { goal?: Goal }) | null {
  const role = world.me.chats?.some(c => c.topic === 'meet.team') ? null : activeRole(world)
  return role && { ...role, goal: world.me.goal }
}
