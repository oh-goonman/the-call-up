import { expect, test } from 'vitest'
import { openDay, resolveItem, runDay } from '../../src/career/agenda'
import { ruleDecisions } from '../../src/career/decisions'
import { changeStyle } from '../../src/career/career'
import { isTradeWindow } from '../../src/career/trade'
import { OFFSEASON, TRADE_OPEN_WEEK } from '../../src/career/rules'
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
  w.offseasonWeek = TRADE_OPEN_WEEK - 1; expect(isTradeWindow(w)).toBe(false)
  w.offseasonWeek = TRADE_OPEN_WEEK; expect(isTradeWindow(w)).toBe(true)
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

test('비시즌 훈련은 고른 그 주의 성장에 반영되고 피로는 그대로다', async () => {
  const run = async (kind: 'batting' | 'rest') => {
    const w = offseason({ offseasonWeek: 7 })
    w.me.offTraining = { kind }
    const id = w.me.playerId, st = w.status[id]; st.fatigue = 30; st.exp = {}
    const a = await openDay(w, ruleDecisions)
    for (const i of a.items.filter(i => i.kind !== 'week')) resolveItem(w, i.id, 'later')
    await runDay(w, ruleDecisions)
    return { exp: st.exp, fatigue: st.fatigue, contact: w.players[id].bat.contact + (st.prog?.contact ?? 0) }
  }
  const trained = await run('batting'), rested = await run('rest')
  expect(trained.exp).toEqual({}) // 다음 주로 넘어가며 남는 훈련이 없다
  expect(trained.contact).toBeGreaterThan(rested.contact) // 같은 난수라 차이는 훈련분이다
  expect(trained.fatigue).toBe(30)
})
