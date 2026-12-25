import { WEAR, wearOf } from './wear'
import { PART_KO } from './injury-cause'
import { isCool } from './chat'
import type { DayReport } from './day'
import { absDay, roll } from './form'
import { ASK, IL_LONG_DAYS, TALK } from './rules'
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
  if (total >= IL_LONG_DAYS) world.me.longInjury = world.year
}

/** 복귀: 앞당겼으면 한동안 위험이 오르고, 긴 부상이었으면 적응 기간이 붙는다. 두 번 불러도 한 번만 */
export function onRecovery(world: World): void {
  const record = world.me.injuries?.at(-1)
  if (record) delete record.open
  const care = world.me.health?.injury
  if (!care) return
  const { rush, longDays, rust } = TALK.medical
  if (care.rushed) addRisk(world, rush.risk, rush.days)
  if (care.delayed) addRisk(world, ASK.delay.risk, ASK.delay.days)
  const st = world.status[world.me.playerId]
  if (care.total >= longDays) st.adaptDays = Math.max(st.adaptDays, care.slow ? rust.slow : rust.normal)
  if (care.total >= longDays) world.me.setback = 'injury'
  delete world.me.health!.injury
}

/** 부상 중이면 그 부상과 관리 기록. 아니면 null */
export const hurt = (world: World) => {
  const injury = world.status[world.me.playerId].injury, care = world.me.health?.injury
  return injury && care ? { injury, care } : null
}

/** 복귀를 앞당긴다. 이미 앞당겼거나 일수가 줄지 않으면 false */
export function rushReturn(world: World): boolean {
  const h = hurt(world)
  if (!h || h.care.rushed || h.care.delayed) return false
  const days = Math.max(h.injury.spec.minDays, Math.round(h.injury.daysLeft * TALK.medical.rush.mult))
  if (days >= h.injury.daysLeft) return false
  h.injury.daysLeft = days
  h.care.rushed = true
  return true
}

/** 복귀를 미룬다(최대 일수까지). 이미 미뤘거나 앞당겼거나 더 늘릴 수 없으면 false */
export function delayReturn(world: World): boolean {
  const h = hurt(world)
  if (!h || h.care.rushed || h.care.delayed) return false
  const days = Math.min(h.injury.spec.maxDays, Math.ceil(h.injury.daysLeft * ASK.delay.mult))
  if (days <= h.injury.daysLeft) return false
  h.injury.daysLeft = days
  h.care.delayed = true
  h.care.slow = true // 적응 기간이 짧아진다
  return true
}

/** 긴 부상의 절반이 지나면 한 번 */
export function rehabTalk(world: World): Pending | null {
  const injury = world.status[world.me.playerId].injury, care = world.me.health?.injury
  if (!injury || !care || care.rehab || care.total < TALK.medical.longDays || injury.daysLeft > care.total / 2) return null
  return { topic: 'medical.rehab', facts: `${injury.name}${injury.spec.part ? `(${PART_KO[injury.spec.part]})` : ''}: 재활 절반이 지났습니다. 약 ${injury.daysLeft}일 남았습니다.`, p: 1 }
}

/** 검진일: 시즌 from일째 뒤의 첫 경기, 그 뒤 gap~gap+spread-1일마다. 지난해 검진은 없던 것으로 친다 */
function checkupDue(world: World, report: DayReport): boolean {
  if (!report.myGame || report.myGame.postponed || report.dayIndex < TALK.medical.checkup.from) return false
  const last = world.me.cool?.['medical.checkup']
  if (last === undefined || Math.floor(last / 1000) !== world.year) return true
  const { gap, spread } = TALK.medical.checkup
  return absDay(world) - last >= gap + Math.floor(roll(world, 'checkupgap', last % 1000) * spread)
}

/** 부상이면 재활만, 건강하고 IL이 아니면 피로·검진 */
export function bodyTalks(world: World, report: DayReport): Pending[] {
  const st = world.status[world.me.playerId]
  if (st.injury) return [rehabTalk(world)].flatMap(p => p ?? [])
  if (st.il) return []
  const found: Pending[] = []
  if (st.fatigue >= TALK.medical.fatigue.from && !isCool(world, 'medical.fatigue', world.dayIndex))
    found.push({ topic: 'medical.fatigue', facts: `피로가 ${Math.round(st.fatigue)}까지 쌓였습니다.`, p: 1 })
  if (wearOf(st) >= WEAR.talk && !isCool(world, 'medical.wear', world.dayIndex))
    found.push({ topic: 'medical.wear', facts: `누적 피로가 ${Math.round(wearOf(st))}까지 쌓였습니다.`, p: 1 })
  if (checkupDue(world, report)) found.push({ topic: 'medical.checkup', facts: '정기 검진을 받았습니다.', p: 1 })
  return found
}
