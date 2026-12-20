import { expect, test } from 'vitest'
import { canPlay, chooseTraining, currentItem, nextDay, openDay, resolveItem, runDay } from '../../src/career/agenda'
import { advanceWeek } from '../../src/career/career'
import { chatGone, TOPICS } from '../../src/career/chat'
import { ruleDecisions, type Decisions } from '../../src/career/decisions'
import { finishIntl } from '../../src/career/intl/day'
import { respondIntl } from '../../src/career/intl/offseason'
import type { World } from '../../src/career/world'
import { npcOf } from '../../src/npc/state'
import { newWorld, pitcherInput } from './fixtures'

async function invited() {
  const w = newWorld(1); w.phase = 'offseason'; w.offseasonWeek = 1
  Object.assign(w.players[w.me.playerId].bat, { contact: 99, power: 99, eye: 99, speed: 99, fielding: 99, arm: 99 })
  for (const k of Object.keys(w.forty)) w.forty[k] = w.forty[k].filter(id => id !== w.me.playerId)
  await advanceWeek(w, ruleDecisions)
  respondIntl(w, true)
  return w
}

function clearItems(w: World) {
  for (let item = currentItem(w); item && item.kind !== 'game' && item.kind !== 'training'; item = currentItem(w)) {
    const chat = item.kind === 'chat' ? w.me.chats!.find(c => c.id === item!.ref)! : null
    resolveItem(w, item.id, chat ? TOPICS[chat.topic].options(w, chat)[0].id : 'ok')
  }
}

async function playOneIntlDay(w: World, d: Decisions = ruleDecisions) {
  clearItems(w)
  if (currentItem(w)?.kind === 'training') await chooseTraining(w, { kind: 'rest' })
  clearItems(w)
  expect(canPlay(w)).toBe(true)
  await runDay(w, d)
  clearItems(w)
  return nextDay(w)
}

test('발탁 뒤 하루: 미팅·훈련·경기, 대회가 끝나면 비시즌으로 돌아온다', async () => {
  const w = await invited()
  const trust = npcOf(w, 'manager').trust, fame: string[] = []
  const a = await openDay(w, ruleDecisions)
  expect(a.items.map(i => i.kind)).toEqual(['meeting', 'training', 'game'])
  expect(a.items[0].text).toContain('번')
  for (let i = 0; i < 10 && w.intl; i++) {
    await openDay(w, ruleDecisions)
    fame.push(...(await playOneIntlDay(w)).map(e => e.text))
  }
  expect([w.intl, w.phase, w.offseasonWeek, w.agenda]).toEqual([undefined, 'offseason', 1, undefined])
  expect(npcOf(w, 'manager').trust).toBe(trust)
  expect(w.me.intl).toHaveLength(1)
  expect(w.me.intl![0].stat.g).toBeGreaterThanOrEqual(3)
  expect(fame.join()).toContain('프리미어12')
})

test('대표팀 감독은 나라마다 따로 있고, 라인업 결정에 그 팀이 전달된다', async () => {
  const w = await invited()
  const seen: (string | undefined)[] = []
  await openDay(w, { ...ruleDecisions, lineup: async ctx => { seen.push(ctx.npcTeam); return ruleDecisions.lineup(ctx) } })
  expect(seen).toEqual(['intl-KOR'])
  expect(npcOf(w, 'manager', 'intl-KOR').name).not.toBe(npcOf(w, 'manager').name)
})

test('대회 중 저장해 열면 같은 날 같은 일정에서 이어진다', async () => {
  const w = await invited()
  await openDay(w, ruleDecisions)
  await playOneIntlDay(w)
  await openDay(w, ruleDecisions)
  const saved: World = JSON.parse(JSON.stringify(w))
  expect(await openDay(saved, ruleDecisions)).toEqual(w.agenda)
})

test('대회 인터뷰는 FA 선수에게도 남는다', () => {
  const w = newWorld(1)
  w.me.freeAgent = true
  expect(chatGone(w, { id: 'x', topic: 'media.interview', role: 'media', title: '', facts: '', line: null, ctx: { intl: 1, good: 1 }, club: 'LAD:MLB' })).toBe(false)
})

test('대회 끝까지는 LLM 없이도 끝난다', async () => {
  const w = await invited()
  await finishIntl(w, ruleDecisions)
  expect(w.intl === undefined || w.status[w.me.playerId].injury !== null).toBe(true)
})

test('투수도 발탁돼 하루를 치르고 대회를 끝낸다', async () => {
  const w = newWorld(1, pitcherInput); w.phase = 'offseason'; w.offseasonWeek = 1
  Object.assign(w.players[w.me.playerId].pitch!, { velocity: 99, stuff: 99, movement: 99, control: 99, stamina: 99 })
  for (const k of Object.keys(w.forty)) w.forty[k] = w.forty[k].filter(id => id !== w.me.playerId)
  await advanceWeek(w, ruleDecisions)
  respondIntl(w, true)
  await openDay(w, ruleDecisions)
  await playOneIntlDay(w)
  await finishIntl(w, ruleDecisions)
  if (w.intl) return // 다쳐서 멈춤
  expect(w.me.intl![0].stat.g).toBeGreaterThan(0)
  expect(w.me.intl![0].stat.pitch.outs).toBeGreaterThan(0)
})
