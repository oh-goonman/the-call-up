import { itemsFromEvents } from '../agenda'
import { bodyCheck, summarize, tone } from '../career'
import { queueChat } from '../chat'
import type { Decisions } from '../decisions'
import type { CareerEvent } from '../events'
import type { ManagerCall, SideSnapshot } from '../lineup'
import { trainingHurt, type DayReport } from '../day'
import { addPopularity } from '../style'
import { applyAction, autoRest, validateAction } from '../training'
import { npcOf } from '../../npc/state'
import { addNews, type MyAction, type World } from '../world'
import { remember } from '../../npc/state'
import { playAflDay } from '../afl'
import { LEAGUES } from '../fall-leagues'
import { concludeEvent, eventDay, eventOver, inEvent } from '../event-day'
import { playIntlDay } from './tournament'

/** 대회·AFL의 하루: 훈련 → 경기 → 부상·기사·인터뷰. 구단 면담·트레이드·계약은 없다. quiet(대회 끝까지)면 대화를 만들지 않는다. */
export async function stepIntlDay(world: World, action: MyAction, decisions: Decisions, o: { call?: ManagerCall | null; mySide?: SideSnapshot | null; quiet?: boolean; trained?: boolean } = {}): Promise<{ report: DayReport; events: CareerEvent[] }> {
  const why = o.trained ? null : validateAction(world, action)
  if (why) throw new Error(why)
  const me = world.me, events: CareerEvent[] = []
  const note = (kind: CareerEvent['kind'], text: string, from?: CareerEvent['from']) => { addNews(world, text,
    from === 'media' ? 'media' : undefined); if (from === 'media') world.news.at(-1)!.by = { name: npcOf(world, 'media').name, team: world.me.teamId }; events.push({ kind, text, from }) }
  const hadInjury = world.status[me.playerId].injury !== null
  if (!o.trained) applyAction(world, action)
  trainingHurt(world, action, eventDay(world))
  const day = eventDay(world), label = world.afl ? (world.afl.league ? LEAGUES[world.afl.league].name : 'AFL') : '대표팀', intl = !world.afl
  const { myGame } = (world.afl ? playAflDay : playIntlDay)(world, { call: o.call ?? undefined, mySide: o.mySide ?? undefined })
  const inj = world.status[me.playerId].injury
  const report: DayReport = { dayIndex: world.dayIndex, games: myGame ? 1 : 0, postponed: 0, myGame, myInjury: !hadInjury && inj ? inj.spec : null, myRecovered: hadInjury && !inj }
  await bodyCheck(world, decisions, hadInjury, note, events)
  const t = tone(report)
  if (t) {
    const m = await decisions.media({ tone: t, summary: summarize(report), name: world.players[me.playerId].name, day: report.dayIndex })
    addPopularity(world, m.popularityDelta)
    remember(world, 'media', `${label} ${day + 1}일차 ${summarize(report)}`)
    if (!o.quiet) {
      const facts = t === 'great' ? `${label} 경기에서 크게 활약했습니다.` : `${label} 경기에서 크게 부진했습니다.`
      const chat = queueChat(world, 'media.interview', facts, { good: t === 'great' ? 1 : 0, ...(intl && { intl: 1 }) })
      events.push({ kind: 'chat', text: facts, from: 'media', chat: chat.id })
    }
  }
  return { report, events }
}

/** 남은 대회를 한 번에 치른다. 내가 새로 다치면 멈추고 그날 저녁 일정을 띄운다. */
export async function finishIntl(world: World, decisions: Decisions): Promise<CareerEvent[]> {
  const events: CareerEvent[] = [], id = world.me.playerId
  const a = world.agenda
  let trained = a?.stage === 'morning' && a.trained ? a.action : null // 이미 고른 훈련은 첫날에 다시 적용하지 않는다
  delete world.agenda
  while (inEvent(world)) {
    if (eventOver(world)) { events.push(...concludeEvent(world)); break }
    const hurt = world.status[id].injury !== null
    const routine = world.me.routine.gameDay
    const action = trained ?? (!autoRest(world, routine, true) && validateAction(world, routine) === null ? routine : { kind: 'rest' as const })
    const r = await stepIntlDay(world, action, decisions, { quiet: true, trained: trained !== null })
    trained = null
    if (!hurt && world.status[id].injury) {
      const items = itemsFromEvents(world, r.events)
      world.agenda = { year: world.year, dayIndex: world.dayIndex, stage: 'evening', planned: true, items, action: null, call: null, side: null, report: r.report, intl: eventDay(world) - 1 }
      return events
    }
    events.push(...r.events)
  }
  return events
}
