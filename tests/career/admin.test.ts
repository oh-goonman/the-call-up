import { describe, expect, test } from 'vitest'
import { ADMIN_EVENTS, adminWhy, runAdmin } from '../../src/career/admin'
import { chatOf, isDone, openDay } from '../../src/career/agenda'
import { stepDay } from '../../src/career/career'
import { ruleDecisions as D } from '../../src/career/decisions'
import { rosterProblems } from '../../src/career/roster'
import type { World } from '../../src/career/world'
import { answerAll, CASES, outcome, playInvite } from '../support/admin'
import { newWorld, REST, strongMe } from '../support/career'

/** 개막 뒤 며칠째, 또는 비시즌 둘째 주(값만 바꾼다)의 월드 */
let cache = ''
async function at(phase: 'offseason' | 'season', week = 1): Promise<World> {
  if (!cache) {
    const w = strongMe(newWorld(1))
    for (let i = 0; i < 3; i++) await stepDay(w, REST, D, { fast: true })
    w.status[w.me.playerId].injury = null
    cache = JSON.stringify(w)
  }
  const w = JSON.parse(cache) as World
  if (phase === 'offseason') { w.phase = 'offseason'; w.offseasonWeek = week }
  delete w.agenda
  w.me.talks = []; w.me.choice = null; w.me.pendingConsent = null; w.me.pendingTrade = null; w.me.chats = []
  return w
}

test('모든 이벤트에 검사 사례가 있다', () => {
  expect(ADMIN_EVENTS.map(e => e.id).filter(id => !CASES.some(c => c[0] === id))).toEqual([])
})

describe('관리자 이벤트', () => {
  test.each(CASES)('%s %s (%s)', async (id, option, phase, setup, force, week) => {
    const w = await at(phase, week)
    setup?.(w)
    await openDay(w, D)
    await answerAll(w)
    const before = structuredClone(w)
    const r = await runAdmin(w, D, id, option, !!force)
    expect(outcome(w, id, option, before)).toBeNull()
    expect(r.problems).toEqual([])
    expect(w.adminUsed).toBe(true)
    // 생긴 것에 답하고 하루(또는 한 주)를 넘길 수 있어야 한다
    await openDay(w, D)
    await answerAll(w)
    playInvite(w)
    // 비시즌은 값만 바꾼 월드라 주를 넘기지 않는다(진짜 비시즌은 admin.slow.test.ts)
    if (phase === 'season') { await stepDay(w, REST, D, { fast: true }); expect(rosterProblems(w)).toEqual([]) }
  }, 60000)
})

test('잇달아 만든 대화는 일정에서 사라지지 않는다', async () => {
  const w = await at('season')
  await openDay(w, D); await answerAll(w)
  await runAdmin(w, D, 'interview', '1', false)
  await runAdmin(w, D, 'fatigue', '60', false)
  await runAdmin(w, D, 'controversy', '', false)
  const asked = w.agenda!.items.filter(i => !isDone(w, i)).flatMap(i => chatOf(w, i)?.topic ?? [])
  expect(asked).toEqual(expect.arrayContaining(['media.interview', 'media.controversy']))
  expect(adminWhy(w, ADMIN_EVENTS.find(e => e.id === 'interview')!, false)).toBeTruthy()
})

test('답을 기다리는 결정이 있으면 덮어쓰지 않는다', async () => {
  const w = await at('offseason', 2)
  w.me.choice = { kind: 'optout' }
  expect(adminWhy(w, ADMIN_EVENTS.find(e => e.id === 'qo')!, true)).toBeTruthy()
})
