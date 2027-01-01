import { expect, test } from 'vitest'
import { runAdmin, skipToOffseason } from '../../src/career/admin'
import { createPreset } from '../../src/career/admin-player'
import { openDay } from '../../src/career/agenda'
import { stepDay } from '../../src/career/career'
import { respondChoice } from '../../src/career/choices'
import { ruleDecisions as D } from '../../src/career/decisions'
import { invitePending, joinEvent } from '../../src/career/event-day'
import { rosterProblems } from '../../src/career/roster'
import type { World } from '../../src/career/world'
import { answerAll, playInvite } from '../support/admin'
import { newWorld, nextWeek, REST, strongMe } from '../support/career'

/** 한 시즌을 마친 비시즌의 월드(week는 0부터) */
let cache = ''
async function winter(week: number): Promise<World> {
  if (!cache) {
    const w = strongMe(newWorld(1))
    while (w.phase !== 'offseason') await stepDay(w, REST, D, { fast: true })
    await nextWeek(w, D)
    if (invitePending(w)) joinEvent(w, false)
    w.status[w.me.playerId].injury = null
    cache = JSON.stringify(w)
  }
  const w = JSON.parse(cache) as World
  while (w.offseasonWeek < week) await nextWeek(w, D)
  delete w.agenda
  w.me.talks = []; w.me.choice = null; w.me.pendingConsent = null; w.me.pendingTrade = null; w.me.chats = []
  return w
}

// 한 건에 1분 가까이 걸려 대표만 돈다
test.each<[id: string, option: string, week: number, yes: boolean | null]>([
  ['qo', '', 2, true], ['qo', '', 2, false], ['option', 'player', 2, false], ['optout', 'major', 2, true],
  ['afl', '', 1, null], ['intl', 'wbc', 1, null],
])('%s %s(%i주, 답 %s): 겨울에 만든 뒤 다음 시즌까지 넘어간다', async (id, option, week, yes) => {
  const w = await winter(week)
  await openDay(w, D)
  await answerAll(w)
  const r = await runAdmin(w, D, id, option, true)
  expect(r.problems).toEqual([])
  if (yes !== null) respondChoice(w, yes)
  await openDay(w, D)
  await answerAll(w)
  playInvite(w)
  for (let i = 0; i < 30 && w.phase === 'offseason' && !w.me.retired; i++) await nextWeek(w, D)
  expect(w.phase).toBe('season')
  expect(rosterProblems(w)).toEqual([])
}, 300000)

test('비시즌으로 건너뛰기: 시험 선수가 한 시즌을 지나 비시즌 첫 주에 닿는다', async () => {
  const w = createPreset('hitter')
  await skipToOffseason(w)
  expect([w.phase, w.offseasonWeek]).toEqual(['offseason', 0])
  expect(rosterProblems(w)).toEqual([])
}, 300000)
