import { expect, test } from 'vitest'
import { openDay, resolveItem, runDay } from '../../src/career/agenda'
import { ruleDecisions } from '../../src/career/decisions'
import { changeStyle } from '../../src/career/offseason'
import { isTradeWindow } from '../../src/career/trade'
import { OFFSEASON } from '../../src/career/rules'
import { fromJson, toJson } from '../../src/save'
import type { World } from '../../src/career/world'
import { newWorld, nextWeek } from './fixtures'

const offseason = (patch: Partial<World> = {}): World => Object.assign(newWorld(1), { phase: 'offseason' as const, offseasonWeek: 0 }, patch)

test('비시즌은 20주이고 한 번에 한 주씩 간다', async () => {
  const w = offseason(), age = w.players[w.me.playerId].age, year = w.year
  for (let wk = 0; wk < 20; wk++) {
    expect([w.phase, w.offseasonWeek]).toEqual(['offseason', wk])
    await nextWeek(w, ruleDecisions)
  }
  expect([w.phase, w.year, w.offseasonWeek]).toEqual(['season', year + 1, 0])
  expect(w.players[w.me.playerId].age).toBe(age + 1)
})

test('트레이드는 윈터미팅 주부터, 스타일은 캠프 전까지', () => {
  const w = offseason()
  w.offseasonWeek = OFFSEASON.meetings - 1; expect(isTradeWindow(w)).toBe(false)
  w.offseasonWeek = OFFSEASON.meetings; expect(isTradeWindow(w)).toBe(true)
  w.offseasonWeek = OFFSEASON.camp - 1; expect(changeStyle(w, 's1', 'power').ok).toBe(true)
  w.offseasonWeek = OFFSEASON.camp; expect(changeStyle(w, 's2', 'power').reason).toContain('스프링캠프')
})

test('6주 비시즌 저장은 20주 번호와 마감으로 옮긴다', () => {
  const w = offseason({ offseasonWeek: 3 })
  delete w.offseasonWeeks
  w.me.talks = [{ kind: 'extension', teamId: w.me.teamId, round: 0, state: 'open', terms: { years: 1, salaryK: 1000 }, history: [], deadlineWeek: 5 }]
  const r = fromJson(toJson(w))
  if (!r.ok) throw new Error(r.reason)
  expect([r.world.offseasonWeek, r.world.offseasonWeeks, r.world.me.talks[0].deadlineWeek]).toEqual([4, 20, 19])
  const again = fromJson(toJson(r.world))
  expect(again.ok && again.world.offseasonWeek).toBe(4)
})

test('비시즌 훈련은 경험치만 쌓고 피로는 그대로다', async () => {
  const w = offseason({ offseasonWeek: 7 })
  w.me.offTraining = { kind: 'batting' }
  const st = w.status[w.me.playerId]; st.fatigue = 30; st.exp = {}
  const a = await openDay(w, ruleDecisions)
  for (const i of a.items.filter(i => i.kind !== 'week')) resolveItem(w, i.id, 'later')
  await runDay(w, ruleDecisions)
  expect(st.exp.contact).toBeGreaterThanOrEqual(4 * OFFSEASON.trainDays)
  expect(st.fatigue).toBe(30)
})
