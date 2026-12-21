import { expect, test } from 'vitest'
import { fastAgenda, openDay, runDay } from '../../src/career/agenda'
import { ruleDecisions as D } from '../../src/career/decisions'
import type { CareerEvent } from '../../src/career/events'
import { OFFSEASON } from '../../src/career/rules'
import { clubKey, emptyStat, type World } from '../../src/career/world'
import { dayNotices, fastNotices } from '../../src/ui/format'
import { newWorld, nextWeek } from './fixtures'

/** 올스타를 뽑는 날 아침의 메이저 주전 */
function eve(): World {
  const w = newWorld(1)
  const me = w.players[w.me.playerId], from = w.clubs[clubKey(w.me.teamId, w.me.level)], to = w.clubs[clubKey(w.me.teamId, 'MLB')]
  const other = to.find(id => w.players[id].position === me.position)!
  from[from.indexOf(me.id)] = other; to[to.indexOf(other)] = me.id; w.me.level = 'MLB'
  for (const k of Object.keys(me.bat!)) (me.bat as unknown as Record<string, number>)[k] = 95
  w.dayIndex = w.schedule.findIndex(d => d.kind === 'allstar') - 1
  // 올스타는 타자 150타석을 채워야 뽑힌다
  const line = emptyStat(); line.g = 70; Object.assign(line.bat, { pa: 300, ab: 260, h: 100, d: 20, hr: 20, bb: 35, k: 50 }); w.stats[me.id] = line
  w.me.popularity = 100
  delete w.me.debut
  return w
}
const star = /올스타에 선정/
const oneDay = async (w: World) => {
  delete w.agenda
  await openDay(w, D)
  for (const i of w.agenda!.items) if (i.kind !== 'game') i.done = true
  w.agenda!.planned = true
  const events = await runDay(w, D)
  return { notices: dayNotices(events).map(e => e.text), items: w.agenda!.items.map(i => i.text) }
}

test('올스타 선정은 뽑은 날 일정에 한 번만 뜬다', async () => {
  const w = eve()
  const picked = await oneDay(w)
  expect(picked.items.filter(t => star.test(t))).toHaveLength(1)
  expect(picked.notices.filter(t => star.test(t))).toEqual([])
  const game = await oneDay(w) // 올스타전 당일
  expect([...game.items, ...game.notices].filter(t => star.test(t))).toEqual([])
}, 120_000)

test('빠르게 넘긴 뒤 일정 항목이 된 일은 알림에 뜨지 않는다', async () => {
  const w = eve(), before = new Set(w.news)
  const r = await fastAgenda(w, 'week', D)
  expect(w.agenda!.items.filter(i => star.test(i.text))).toHaveLength(1)
  expect(fastNotices(w, before, r.events, r.told).filter(e => star.test(e.text))).toEqual([])
}, 120_000)

test('캠프 예고와 시즌 시작은 알림에 뜨지 않는다', async () => {
  const w = newWorld(1), year = w.year, events: CareerEvent[] = []
  Object.assign(w, { phase: 'offseason', offseasonWeek: OFFSEASON.camp - 1, dayIndex: 200 })
  for (let i = 0; i < OFFSEASON.weeks && w.phase === 'offseason'; i++) events.push(...await nextWeek(w, D))
  expect(w.year).toBe(year + 1)
  expect(dayNotices(events).map(e => e.text).filter(t => /스프링캠프가 시작|시즌이 시작/.test(t))).toEqual([])
  expect(w.news.some(n => /스프링캠프가 시작/.test(n.text))).toBe(false)
  expect(w.news.some(n => /시즌이 시작/.test(n.text))).toBe(true) // 소식함 기록은 남는다
}, 120_000)
