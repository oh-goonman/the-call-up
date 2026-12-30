import { stintLog } from './form'
import { rotationOf, usageOn } from './lineup'
import { heldSlot } from './batting-order'
import { PEN_NAME, requestedPenRole } from './pen'
import { clubKey, type PenRole, type World } from './world'
import { activeRole } from './role'

/** 타순 역할명: 1번 리드오프, 2번 테이블세터, 3~5번 클린업트리오, 6~9번 하위 타선 */
export const orderRole = (slot: number): string => slot === 1 ? '리드오프' : slot === 2 ? '테이블세터' : slot <= 5 ? '클린업트리오' : '하위 타선'

/**
 * 하루 화면에 보이는 내 보직. 보이지 않으면(화면에는 '-') undefined.
 * - 감독 면담(meet.team)을 확인하기 전, 지금 팀·레벨의 방침이 없을 때(이동 뒤 면담 전), 부상·부상자 명단·FA일 때는 보이지 않는다.
 * - 승격·강등·이적 뒤의 투수는 새 구단에서 처음 등판하거나 보직을 통보받기 전까지 보이지 않는다.
 * - 투수: 선발 로테이션이면 선발 투수. 불펜이면 요청해 맡은 보직이나 감독이 알린 보직(새 보직 통보를 확인하기 전에는 이전에 알린 보직), 없으면 불펜투수(미정).
 * - 타자: 감독이 정한 타자 보직(batting-order.ts). 보직이 없으면 최근 10경기에서 가장 자주 선발로 나간 타순의 역할명. 선발이 20% 미만이면 벤치 요원. 기록이 없으면 보이지 않는다.
 */
export function shownJob(world: World): string | undefined {
  const me = world.me, p = world.players[me.playerId], st = world.status[me.playerId], chats = me.chats ?? []
  if (chats.some(c => c.topic === 'meet.team') || !activeRole(world)) return undefined
  if (st.injury || st.il || me.freeAgent) return undefined
  if (p.position === 'P') {
    const key = clubKey(me.teamId, me.level)
    const stint = stintLog(world), all = (me.log ?? []).filter(e => !e.out), prev = all[all.length - stint.length - 1]
    const heard = me.penTold?.club === key || chats.some(c => c.topic === 'usage.pen' && c.club === key) || !!requestedPenRole(world)
    if (prev && prev.club !== key && !stint.some(e => e.played) && !heard) return undefined   // 옮긴 뒤 아직 던지지도, 보직을 듣지도 않았다
    if (rotationOf(world, world.clubs[key] ?? []).some(x => x.id === me.playerId)) return '선발 투수' // 선발 여부를 먼저 본다: 옛 불펜 보직 기록이 남아 있어도 선발이면 선발 투수
    const pending = chats.find(c => c.topic === 'usage.pen' && c.club === key)
    const told = pending ? (pending.ctx.oldRole as PenRole | undefined) : me.penTold?.club === key ? me.penTold.role : undefined
    const role = requestedPenRole(world) ?? told
    return role ? PEN_NAME[role] : '불펜투수(미정)' // 보직이 아직 없거나, 배정은 받았지만 감독이 알리기 전이다
  }
  const recent = stintLog(world).filter(e => !e.sat).slice(-10), starts = recent.filter(e => e.started && e.slot)
  const key = clubKey(me.teamId, me.level), told = me.batTold?.club === key ? me.batTold.slot : undefined
  // 경기 기록이 쌓이기 전에는 면담에서 들은 보직을 보인다
  if (!recent.length && told === undefined) return undefined
  if (recent.length ? starts.length / recent.length < 0.2 : told === 0) return '벤치 요원'
  // 감독이 정한 보직. 바뀐 보직을 통보받기 전에는 이전 것을 보이고, 요청으로 타순을 옮긴 동안은 옮긴 자리를 보인다
  const pending = chats.find(c => c.topic === 'usage.slot' && c.club === key)
  const held = heldSlot(world.order?.[key], me.playerId) + 1
  if (pending?.ctx.oldSlot) return orderRole(Number(pending.ctx.oldSlot))
  const use = usageOn(world, world.clubs[key], me.teamId, world.dayIndex)
  if (use.to) return orderRole(use.to)
  if (held) return orderRole(Math.max(1, Math.min(9, held + use.delta)))
  if (!starts.length) return told ? orderRole(told) : undefined
  const count = new Map<number, number>()
  for (const e of starts) count.set(e.slot!, (count.get(e.slot!) ?? 0) + 1)
  const top = Math.max(...count.values())
  return orderRole([...starts].reverse().find(e => count.get(e.slot!) === top)!.slot!) // 같으면 가장 최근
}
