import type { Level } from '../data/teams'
import type { World } from './world'

/** 감독이 정한 팀 안의 신분. 출전 방식(lineup)에 계속 적용된다 */
export type Role = 'core' | 'ready' | 'prospect' | 'specialist'
export type Plan = 'play' | 'develop' | 'convert' | 'rebuild'
export type RoleState = { role: Role; plan: Plan; teamId: string; level: Level; year: number; slump?: number }   // slump: 부진 면담을 한 해

export const ROLE_NAME: Record<Role, string> = { core: '전력 핵심', ready: '즉시전력감', prospect: '유망주', specialist: '스페셜리스트' }
export const PLAN_NAME: Record<Plan, string> = { play: '실전 투입', develop: '장기 육성', convert: '진로 재설계', rebuild: '재정비' }

/** 지금 팀·레벨에서 받은 방침만 유효하다 */
export function activeRole(world: World): RoleState | null {
  const { me } = world
  return me.role && me.role.teamId === me.teamId && me.role.level === me.level ? me.role : null
}

/** 화면에 보이는 방침. 면담을 확인하기 전에는 감추지만 기용에는 이미 적용한다 */
export const shownRole = (world: World): RoleState | null => (world.me.chats?.some(c => c.topic === 'meet.team') ? null : activeRole(world))
