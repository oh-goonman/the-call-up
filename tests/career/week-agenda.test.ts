import { expect, test } from 'vitest'
import { canNextDay, canPlay, currentItem, nextDay, openDay, resolveItem, runDay } from '../../src/career/agenda'
import { ruleDecisions as D } from '../../src/career/decisions'
import { respondIntl } from '../../src/career/intl/offseason'
import { dayHeader, needsOpenDay } from '../../src/ui/format'
import type { World } from '../../src/career/world'
import { newWorld } from './fixtures'

const offseason = (): World => Object.assign(newWorld(1), { phase: 'offseason' as const, offseasonWeek: 0 })
const clear = (w: World) => {
  for (let item = currentItem(w); item && item.kind !== 'week'; item = currentItem(w)) {
    const options = item.kind === 'talk' ? ['later'] : ['ok', 'no', 'later', 'skip', 'a', 'b', 'c']
    if (item.kind === 'chat') { item.done = true; continue }
    if (!options.some(o => { try { resolveItem(w, item!.id, o); return true } catch { return false } })) throw new Error(`못 넘긴 항목: ${item.kind}`)
  }
}

test('비시즌에도 일정이 열리고, 마지막 항목은 이번 주다', async () => {
  const w = offseason(); w.me.offMet = true // 비시즌 면담은 off-meeting.test.ts
  expect(needsOpenDay(w)).toBe(true)
  const a = await openDay(w, D)
  expect(a.items.map(i => i.kind)).toEqual(['week'])
  expect(a.items[0].title).toBe('비시즌 1/20주 · 11월 1주')
  expect(canPlay(w)).toBe(true)
  expect(needsOpenDay(w)).toBe(false)
  expect(dayHeader(w)).toBe(`비시즌 · ${w.year}년`)
})

test('진행하면 한 주가 넘어가고 20주를 지나면 다음 시즌이다', async () => {
  const w = offseason(), year = w.year
  for (let i = 0; i < 24 && w.phase === 'offseason'; i++) {
    const a = await openDay(w, D)
    clear(w)
    expect(a.week).toBe(w.offseasonWeek)
    const before = w.offseasonWeek
    await runDay(w, D, true) // 캠프 주는 이번 주 경기를 한 번에 치른다
    if (w.intl) respondIntl(w, false) // 대표팀 초청이 온 주는 답한 뒤에 다시 진행한다
    else if (w.phase === 'offseason') expect(w.offseasonWeek).toBe(before + 1)
    if (w.agenda) { clear(w); if (canNextDay(w)) nextDay(w) }
    expect(w.agenda).toBeUndefined()
  }
  expect(w.phase).toBe('season')
  expect(w.year).toBe(year + 1)
  expect(w.me.offMet).toBeUndefined() // 다음 비시즌에 다시 면담한다
})

test('기다리는 선택은 이번 주보다 먼저 답해야 한다', async () => {
  const w = offseason(); w.me.offMet = true // 비시즌 면담은 off-meeting.test.ts
  w.me.pendingOffer = { kind: 'expand', position: '2B', reason: 'opportunity' }
  const a = await openDay(w, D)
  expect(a.items.map(i => i.kind)).toEqual(['position', 'week'])
  expect(canPlay(w)).toBe(false)
  resolveItem(w, a.items[0].id, 'no')
  expect(canPlay(w)).toBe(true)
})
