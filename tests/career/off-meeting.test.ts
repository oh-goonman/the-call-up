import { expect, test } from 'vitest'
import { canPlay, chatOf, fastAgenda, openDay, resolveItem, type AgendaItem } from '../../src/career/agenda'
import { advanceWeek } from '../../src/career/career'
import type { Chat } from '../../src/career/chat'
import { ruleDecisions } from '../../src/career/decisions'
import { OFFSEASON } from '../../src/career/rules'
import type { World } from '../../src/career/world'
import { newWorld } from './fixtures'

const offseason = (week = 0) => { const w = newWorld(1); w.phase = 'offseason'; w.offseasonWeek = week; return w }
const meeting = async (w: World) => (await openDay(w, ruleDecisions)).items.find(i => i.kind === 'offmeet')

test('비시즌 첫 주에 면담이 한 번 뜨고, 마쳐야 주를 넘긴다', async () => {
  const w = offseason()
  const item = (await meeting(w))!
  expect(w.agenda!.items.map(i => i.kind).slice(-2)).toEqual(['offmeet', 'week'])
  expect(canPlay(w)).toBe(false)
  await expect(fastAgenda(w, 'week', ruleDecisions)).rejects.toThrow('면담')
  resolveItem(w, item.id, 'ok')
  expect(canPlay(w)).toBe(true)
  delete w.agenda // 같은 주를 다시 열어도
  expect(await meeting(w)).toBeUndefined()
})

test('둘째 주부터와 무소속에게는 면담이 없다', async () => {
  expect(await meeting(offseason(1))).toBeUndefined()
  const free = offseason(); free.me.freeAgent = true
  expect(await meeting(free)).toBeUndefined()
})

test('윈터미팅 주에 코치의 스타일 제안을 따로 보내지 않는다', async () => {
  const w = offseason(OFFSEASON.winter)
  Object.assign(w.players[w.me.playerId].bat, { contact: 30, power: 70, eye: 50, speed: 50, fielding: 50, arm: 50 })
  w.players[w.me.playerId].batStyles.s1 = 'contact'
  await advanceWeek(w, ruleDecisions)
  expect(w.me.chats?.some(c => (c.topic as string) === 'coach.style')).toBeFalsy()
})

test('없어진 주제의 대화가 남은 저장은 지난 것으로 본다', () => {
  const w = offseason()
  const old = { id: 'x', topic: 'coach.style', role: 'coach', title: '코칭', facts: '', line: null, ctx: {} } as unknown as Chat
  w.me.chats = [old]
  expect(chatOf(w, { id: 'a', kind: 'chat', ref: 'x', title: '', text: '', done: false } as AgendaItem)).toBeUndefined()
})
