import { npcOf } from '../npc/state'
import { autoAnswer, isCool, queueChat, TOPICS, type Chat, type TopicId } from './chat'
import type { DayReport } from './day'
import type { CareerEvent } from './events'
import { baselineAvg, benchStreak, fireP, hitWindow, inningsText, persona, roll, startedRecently, startsWindow, stintLog } from './form'
import { TALK } from './rules'
import type { GameEntry, World } from './world'

export type Pending = { topic: TopicId; facts: string; ctx?: Chat['ctx']; sev: number }

const ROLE = { SP: '선발', RP: '불펜' }
const avgText = (x: number) => x.toFixed(3).replace(/^0/, '')

/** 오늘 경기에서 선발에서 빠졌거나 타순·보직이 바뀌었는지. 내가 고른 조정과 거기서 돌아온 것은 말하지 않는다 */
function usageTalk(world: World, today: GameEntry[], day: number): Pending | null {
  const sev = TALK.fire.usageSev
  const before = stintLog(world).filter(e => e.d !== day)
  const moved = today.some(e => e.moved)
  if (world.players[world.me.playerId].position === 'P') {
    const last = before.filter(e => e.role).at(-1)
    const oldRole = last?.role, newRole = today.flatMap(e => e.role ?? []).at(-1)
    if (moved || last?.moved || !oldRole || !newRole || oldRole === newRole) return null
    return { topic: 'usage.slot', facts: `보직이 ${ROLE[oldRole]}에서 ${ROLE[newRole]}으로 바뀌었습니다.`, ctx: { oldRole, newRole }, sev }
  }
  if (!today.some(e => e.started)) {
    if (today.some(e => e.sat)) return null
    const { of, starts, streak } = TALK.benched
    const recent = startedRecently(world, of, day), run = benchStreak(world)
    const facts = recent >= starts ? `최근 ${of}경기 중 ${recent}경기 선발이었는데 오늘은 선발에서 빠졌습니다.`
      : run >= streak ? `${run}경기 연속 선발에서 빠졌습니다.` : null
    return facts ? { topic: 'usage.bench', facts, sev } : null
  }
  const last = before.filter(e => e.started).at(-1)
  const oldSlot = last?.slot, newSlot = today.flatMap(e => (e.started ? e.slot ?? [] : [])).at(-1)
  if (moved || last?.moved || oldSlot == null || newSlot === undefined || Math.abs(newSlot - oldSlot) < TALK.slotMove) return null
  return { topic: 'usage.slot', facts: `타순이 ${oldSlot}번에서 ${newSlot}번으로 바뀌었습니다.`, ctx: { oldSlot, newSlot }, sev }
}

/** 장기 조건이 맞으면 단기는 보지 않는다 */
function formTalk(world: World): Pending | null {
  const trait = persona(world, 'manager')
  const wait = (trait.patience - 0.5) * TALK.wait.patience + (npcOf(world, 'manager').trust - 50) / 50 * TALK.wait.trust

  if (world.players[world.me.playerId].position === 'P') {
    const long = (): Pending | null => {
      const w = startsWindow(world, TALK.longPitch.starts)
      if (w.outs < TALK.longPitch.outs) return null
      const era = w.r * 27 / w.outs, slump = TALK.longPitch.slumpEra + wait * TALK.wait.era
      const line = era >= slump ? slump : era <= TALK.longPitch.hotEra ? TALK.longPitch.hotEra : null
      if (line === null) return null
      return { topic: line === slump ? 'form.longCold' : 'form.longHot', facts: `최근 선발 ${w.n}경기 평균자책 ${era.toFixed(2)}`, sev: Math.abs(era - line) / TALK.fire.eraDiff }
    }
    const short = (): Pending | null => {
      const { starts, slumpOuts, slumpR, hotOuts, hotR } = TALK.shortPitch
      const w = startsWindow(world, starts)
      if (w.n < starts) return null
      const cold = w.recent.every(p => p.outs <= slumpOuts && p.r >= slumpR)
      if (!cold && !w.recent.every(p => p.outs >= hotOuts && p.r <= hotR)) return null
      return { topic: cold ? 'form.shortCold' : 'form.shortHot', facts: `최근 선발 ${starts}경기 ${inningsText(w.outs)} ${w.r}실점`, sev: TALK.fire.shortPitchSev }
    }
    return long() ?? short()
  }

  const adj = Math.max(-TALK.baseline.cap, Math.min(TALK.baseline.cap, (baselineAvg(world) - TALK.baseline.avg) * TALK.baseline.scale))
  const hit = (rule: typeof TALK.shortHit, cold: TopicId, hot: TopicId): Pending | null => {
    const w = hitWindow(world, rule.games)
    if (w.ab < rule.ab) return null
    const avg = w.h / w.ab, slump = rule.slump + adj - wait, high = rule.hot + adj
    const line = avg < slump ? slump : avg >= high ? high : null
    if (line === null) return null
    return { topic: line === slump ? cold : hot, facts: `최근 ${w.n}경기 타율 ${avgText(avg)}(${w.ab}타수 ${w.h}안타)`, sev: Math.abs(avg - line) / TALK.fire.avgDiff }
  }
  return hit(TALK.longHit, 'form.longCold', 'form.longHot') ?? hit(TALK.shortHit, 'form.shortCold', 'form.shortHot')
}

/** 판정만 한다. 상태를 바꾸지 않는다 */
export function managerTalks(world: World, report: DayReport): Pending[] {
  const st = world.status[world.me.playerId]
  const log = stintLog(world), today = log.filter(e => e.d === report.dayIndex)
  if (st.injury || st.il || log.length < TALK.minLog || !today.length) return []
  return [usageTalk(world, today, report.dayIndex), formTalk(world)]
    .flatMap(p => (p && !isCool(world, p.topic, world.dayIndex) ? [p] : []))
}

/** 가벼운 대화를 남기는 순서: 성적, 코칭, 논란, 인터뷰 */
const rank = (t: TopicId) => t.startsWith('form.') ? 0 : t.startsWith('coach.') ? 1 : t === 'media.controversy' ? 2 : 3

/** day는 방금 치른 경기의 dayIndex. 빠르게 넘기기면 가벼운 대화는 바로 자동 대답한다 */
export function openTalks(world: World, found: Pending[], o: { fast: boolean; day: number }): CareerEvent[] {
  const fresh = found.filter(p => !world.me.chats?.some(c => c.topic === p.topic))
  const light = fresh.filter(p => TOPICS[p.topic].light).sort((a, b) => rank(a.topic) - rank(b.topic)).slice(0, TALK.lightPerDay)
  const events: CareerEvent[] = []
  for (const p of [...fresh.filter(p => !TOPICS[p.topic].light), ...light]) {
    if (roll(world, p.topic, o.day) >= fireP(p.sev)) continue
    const chat = queueChat(world, p.topic, p.facts, p.ctx)
    const isLight = TOPICS[p.topic].light
    if (o.fast && isLight) autoAnswer(world, chat)
    else events.push({ kind: isLight ? 'chat' : 'usage', text: p.facts, from: chat.role, chat: chat.id })
  }
  return events
}
