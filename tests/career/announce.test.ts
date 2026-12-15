import { expect, test } from 'vitest'
import { openDay, resolveItem, currentItem, itemsFromEvents } from '../../src/career/agenda'
import { respondIntl } from '../../src/career/intl/offseason'
import { advanceWeek } from '../../src/career/offseason'
import { createTournament } from '../../src/career/intl/tournament'
import { INTL } from '../../src/career/rules'
import { newWorld, strongMe } from './fixtures'
import { ruleDecisions } from '../../src/career/decisions'

const wbc = (seed: number, age = 24) => {
  const w = newWorld(seed, { age })
  Object.assign(w, { phase: 'offseason', year: 2029, offseasonWeek: INTL.wbcWeek, dayIndex: 200 })
  return w
}

test('대표팀 발탁: 일정에 명단 발표 항목이 뜨고 내 이름이 있다', async () => {
  const w = strongMe(wbc(1))
  createTournament(w, 'wbc')
  const a = await openDay(w, ruleDecisions)
  expect(a.items).toHaveLength(1)
  expect(a.items[0]).toMatchObject({ kind: 'announce', ref: 'invite' })
  expect(a.items[0].roster!.some(r => r.me)).toBe(true)
  expect(currentItem(w)!.kind).toBe('announce')
  respondIntl(w, false)
  expect(currentItem(w)).toBeNull()
})

test('뽑히지 않아도 명단 발표 항목이 뜬다(확인만)', async () => {
  const w = wbc(4, 19) // 시드 1은 이 능력치로 발탁된다(선수 생성이 바뀌면 시드를 다시 고른다)
  const events = await advanceWeek(w, ruleDecisions)
  const items = itemsFromEvents(w, events)
  const item = items.find(i => i.kind === 'announce')!
  expect(item.ref).toBeUndefined()
  expect(item.roster!.length).toBeGreaterThan(20)
  expect(item.roster!.some(r => r.me)).toBe(false)
  expect(item.roster!.every(r => r.name && r.team)).toBe(true)
  w.agenda = { year: w.year, dayIndex: w.dayIndex, stage: 'evening', planned: true, items, action: null, call: null, side: null, coached: false, report: null }
  for (let i = 0; i < items.indexOf(item); i++) resolveItem(w, items[i].id, 'ok')
  resolveItem(w, item.id, 'ok')
  expect(item.done).toBe(true)
})
