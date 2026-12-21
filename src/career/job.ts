import { GOAL_NAME, specialty, widenGoal } from './goal'
import { rotationOf } from './lineup'
import { PEN_NAME, shownPenRole } from './pen'
import { ELIGIBLE_SKILL } from '../sim/types'
import { keysOf } from '../util'
import { clubKey, type World } from './world'

/** 하루 화면에 보이는 내 보직. 투수는 선발 투수나 불펜 보직, 타자는 지금 맡을 수 있는 자리를 담는 목표 이름(전문 유격수, 코너 내야수, 내야 유틸리티 …) */
export function shownJob(world: World): string | undefined {
  const me = world.me, p = world.players[me.playerId], st = world.status[me.playerId]
  if (p.position === 'P') {
    const role = shownPenRole(world)
    if (role) return PEN_NAME[role]
    if (st.injury || st.il || me.freeAgent) return undefined
    return rotationOf(world, world.clubs[clubKey(me.teamId, me.level)] ?? []).some(x => x.id === me.playerId) ? '선발 투수' : '불펜 투수'
  }
  // 타자: 지금 맡을 수 있는 자리를 모두 담는 가장 좁은 목표(코너 내야수, 내야 유틸리티 등). 육성 목표와 같은 이름을 쓴다
  const skill = p.posSkill, eligible = skill ? keysOf(skill).filter(x => skill[x] >= ELIGIBLE_SKILL) : []
  return GOAL_NAME[widenGoal(specialty(world), eligible)]
}
