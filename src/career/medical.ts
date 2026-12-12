import { absDay } from './form'
import { TALK } from './rules'
import type { Pending } from './talks'
import type { World } from './world'

/** 오늘부터 days일 뒤까지 내 선수의 부상 확률에 mult를 곱한다. */
export function addRisk(world: World, mult: number, days: number): void {
  const health = (world.me.health ??= {})
  health.risk = [...(health.risk ?? []), { mult, until: absDay(world) + days }]
}

/** 그날(dayIndex) 유효한 부상 확률 배수의 곱. 없으면 1. */
export function injuryRisk(world: World, day = world.dayIndex): number {
  const today = absDay(world, day)
  return (world.me.health?.risk ?? []).reduce((m, r) => r.until >= today ? m * r.mult : m, 1)
}

/** 새 부상. 지난 부상의 재활·복귀 선택은 버린다 */
export function onInjury(world: World): void {
  const total = world.status[world.me.playerId].injury!.daysLeft
  ;(world.me.health ??= {}).injury = { total }
}

/** 복귀: 앞당겼으면 한동안 위험이 오르고, 긴 부상이었으면 적응 기간이 붙는다. 두 번 불러도 한 번만 */
export function onRecovery(world: World): void {
  const care = world.me.health?.injury
  if (!care) return
  const { rush, longDays, rust } = TALK.medical
  if (care.rushed) addRisk(world, rush.risk, rush.days)
  const st = world.status[world.me.playerId]
  if (care.total >= longDays) st.adaptDays = Math.max(st.adaptDays, care.slow ? rust.slow : rust.normal)
  delete world.me.health!.injury
}

/** 긴 부상의 절반이 지나면 한 번 */
export function rehabTalk(world: World): Pending | null {
  const injury = world.status[world.me.playerId].injury, care = world.me.health?.injury
  if (!injury || !care || care.rehab || care.total < TALK.medical.longDays || injury.daysLeft > care.total / 2) return null
  return { topic: 'medical.rehab', facts: `${injury.name}: 재활 절반이 지났습니다. 약 ${injury.daysLeft}일 남았습니다.`, p: 1 }
}
