import { GOAL_NAME, specialty, widenGoal } from './goal'
import { rotationOf } from './lineup'
import { myPenRole, PEN_NAME, requestedPenRole } from './pen'
import { ELIGIBLE_SKILL } from '../sim/types'
import { keysOf } from '../util'
import { clubKey, type PenRole, type World } from './world'

/**
 * 하루 화면에 보이는 내 보직. 투수는 선발 투수나 불펜 보직, 타자는 지금 맡을 수 있는 자리를 담는 목표 이름(전문 유격수, 코너 내야수, 내야 유틸리티 …).
 * 감독이 알리기 전에는 보이지 않는다: 감독 면담(meet.team)을 확인하기 전에는 모두, 불펜 보직은 감독이 알린 것만(새 보직 통보를 확인하기 전에는 이전에 알린 보직)
 */
export function shownJob(world: World): string | undefined {
  const me = world.me, p = world.players[me.playerId], st = world.status[me.playerId], chats = me.chats ?? []
  if (chats.some(c => c.topic === 'meet.team')) return undefined
  if (p.position === 'P') {
    const key = clubKey(me.teamId, me.level)
    const pending = chats.find(c => c.topic === 'usage.pen' && c.club === key)
    const told = pending ? (pending.ctx.oldRole as PenRole | undefined) : me.penTold?.club === key ? me.penTold.role : undefined
    const role = requestedPenRole(world) ?? told
    if (role) return PEN_NAME[role]
    if (myPenRole(world) || pending) return undefined // 배정은 받았지만 아직 알리지 않았다
    if (st.injury || st.il || me.freeAgent) return undefined
    return rotationOf(world, world.clubs[key] ?? []).some(x => x.id === me.playerId) ? '선발 투수' : '불펜 투수'
  }
  // 타자: 지금 맡을 수 있는 자리를 모두 담는 가장 좁은 목표(코너 내야수, 내야 유틸리티 등). 육성 목표와 같은 이름을 쓴다
  const skill = p.posSkill, eligible = skill ? keysOf(skill).filter(x => skill[x] >= ELIGIBLE_SKILL) : []
  return GOAL_NAME[widenGoal(specialty(world), eligible)]
}
