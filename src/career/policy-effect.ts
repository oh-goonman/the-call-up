import { clamp } from '../util'
import type { RequestId } from './requests'
import type { Direction } from './opinions'
import type { AgendaId } from './meeting'
import { activePolicy } from './policy-ai'
import type { World } from './world'

/**
 * 월간 회의에서 정해진 내 구단의 방침이 효과를 내는 곳(D-4c, 내 구단만).
 * 요청 수락 확률에는 한 방침당 ±2~3%p, 합쳐서 ±3%p까지만 얹힌다. 선수 평가에는 ±0.5점을 얹는다.
 */
export const POLICY_CAP = 0.03

const on = (world: World, id: AgendaId): boolean => {
  const r = activePolicy(world, world.me.teamId)?.[id]
  return !!r && r.state !== 'none' && !(id === 'generation' && r.state === 'young')
}
const policyOf = (world: World, id: AgendaId): string | undefined => activePolicy(world, world.me.teamId)?.[id].policy

/** 젊게 가는 방침(세대교체·리빌딩·육성)이 선수 나이에 거는 쏠림. 윈나우는 반대 */
function youthLean(world: World, age: number): number {
  const young = ['generation', 'rebuild', 'develop'].filter(id => on(world, id as AgendaId)).length
  // 육성 방향 방침의 강도: 유망주형 코치는 젊은 선수 쪽을 조금 더, 베테랑형 코치는 조금 덜 민다(반대 연령대를 깎지는 않는다)
  const dev = on(world, 'develop') && age <= 25 ? (activePolicy(world, world.me.teamId)?.develop.arg === 'youth' ? 0.2 : activePolicy(world, world.me.teamId)?.develop.arg === 'veteran' ? -0.2 : 0) : 0
  return (young ? (age <= 25 ? 1 + dev : age >= 31 ? -0.7 : 0) : 0) + (on(world, 'winNow') ? (age >= 29 ? 0.7 : age <= 24 ? -0.7 : 0) : 0)
}

/** 요청 한 건에 얹히는 방침의 영향(확률에 더할 값)과 한 줄 설명 */
export function policyShift(world: World, id: RequestId, dir: Direction): { shift: number; text?: string } {
  const age = world.players[world.me.playerId].age
  let shift = 0, why = ''
  const add = (x: number, t: string) => { shift += x; why = why || t }
  if (id === 'mgr.start' || id === 'mgr.slot') { const y = youthLean(world, age); if (y) add(0.025 * y, y > 0 ? '구단이 젊은 선수에게 기회를 주는 방침입니다' : '구단이 지금 전력을 우선하는 방침입니다') }
  if (id === 'mgr.rest' || id === 'mgr.rotation') { if (on(world, 'fatigue')) add(0.03, '구단이 휴식과 로테이션을 늘리는 방침입니다'); else if (on(world, 'injury')) add(0.02, '구단이 부상 관리를 강화하는 방침입니다') }
  if (id === 'mgr.start' && on(world, 'fatigue')) add(-0.02, '구단이 체력 관리를 강화하는 방침입니다')
  if (id === 'coach.focus') {
    if (on(world, 'develop') && age <= 27) add(0.02, '구단이 육성에 힘을 싣는 방침입니다')
    if (on(world, 'fatigue')) add(-0.02, '구단이 훈련 강도를 낮추는 방침입니다')
  }
  if (id === 'front.extend') {
    const f = policyOf(world, 'finance')
    if (f === 'tighten') add(-0.02, '구단이 재정을 긴축하는 방침입니다')
    else if (f === 'expand') add(0.02, '구단이 영입 예산을 늘리는 방침입니다')
    const y = youthLean(world, age); if (y) add(0.02 * y, y > 0 ? '구단이 젊은 선수를 붙잡으려는 방침입니다' : '구단이 세대교체를 하려는 방침입니다')
  }
  void dir
  shift = clamp(shift, -POLICY_CAP, POLICY_CAP)
  return shift ? { shift, text: why } : { shift: 0 }
}

/** 선수 평가(라인업 등)에 얹는 방침 보정(±0.5): 내 구단의 선수만 */
export function policyMerit(world: World, age: number, teamId: string | undefined): number {
  return teamId === world.me.teamId ? 0.5 * clamp(youthLean(world, age), -1, 1) : 0
}

/** 구단 방침이 이 선수에게 걸리는 방향을 한 문장으로(통보 근거용). 걸리지 않으면 null */
export function policyFact(world: World): { text: string; side: 'up' | 'down' } | null {
  const lean = youthLean(world, world.players[world.me.playerId].age)
  if (!lean) return null
  const youth = ['generation', 'rebuild', 'develop'].some(id => on(world, id as AgendaId))
  return { text: youth ? '구단은 지금 젊은 선수의 기회를 늘리는 방침입니다.' : '구단은 지금 전력을 우선하는 방침입니다.', side: lean > 0 ? 'up' : 'down' }
}
