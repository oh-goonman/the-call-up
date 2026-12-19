import { onRecovery } from './medical'
import { EARLY_CAMP } from './rules'
import { addNews, type World } from './world'

export type EarlyCampKind = 'prospect' | 'rehab'

/** 조기 집중 캠프에 부를 까닭. 재활(지난 시즌의 긴 부상이나 지금 부상)이 유망주보다 앞선다 */
export function earlyCampKind(world: World): EarlyCampKind | null {
  const { me } = world
  if (me.retired || me.freeAgent) return null
  if (world.status[me.playerId].injury || me.injuries?.some(r => r.year === world.year && r.days >= EARLY_CAMP.longDays)) return 'rehab'
  return me.level !== 'MLB' && world.players[me.playerId].age <= EARLY_CAMP.maxAge ? 'prospect' : null
}

/** 올겨울 캠프에 참가 중이고 지금이 캠프 주면 몇 번째 주인지(1부터). 아니면 0 */
export function earlyCampWeek(world: World): number {
  const camp = world.me.earlyCamp, n = world.offseasonWeek - EARLY_CAMP.week + 1
  return world.phase === 'offseason' && camp?.year === world.year && camp.joined && n >= 1 && n <= EARLY_CAMP.weeks ? n : 0
}

/** 캠프 한 주가 지나갈 때: 재활은 부상 일수를 줄이고, 마지막 주에는 다음 시즌 초의 부상 위험을 바꾼다 */
export function passEarlyCampWeek(world: World): void {
  const n = earlyCampWeek(world)
  if (!n) return
  const kind = world.me.earlyCamp!.kind, st = world.status[world.me.playerId]
  if (kind === 'rehab' && st.injury) {
    st.injury.daysLeft -= EARLY_CAMP.healDays
    if (st.injury.daysLeft <= 0) { st.injury = null; onRecovery(world) }
  }
  if (n < EARLY_CAMP.weeks) return
  const { mult, days } = EARLY_CAMP.risk[kind], health = (world.me.health ??= {})
  // 해가 바뀌면 날짜가 0부터라 addRisk를 쓰지 않고 다음 시즌의 날짜로 적는다
  health.risk = [...(health.risk ?? []), { mult, until: (world.year + 1) * 1000 + days }]
  addNews(world, '조기 집중 캠프를 마쳤습니다', 'mine')
}
