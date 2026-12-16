import { expect, test } from 'vitest'
import { stepDay } from '../../src/career/career'
import { ruleDecisions } from '../../src/career/decisions'
import { clubLog, stintLog } from '../../src/career/form'
import { currentMonth, scheduleRows } from '../../src/ui/schedule'
import { newWorld } from '../career/fixtures'

test('부상으로 결장한 경기도 일정 화면에 점수가 남고, 기용 판단에는 들어가지 않는다', async () => {
  const w = newWorld(1)
  const spec = { name: '햄스트링', severity: 'moderate' as const, minDays: 11, maxDays: 40 }
  w.status[w.me.playerId].injury = { name: spec.name, daysLeft: 30, spec }
  for (let i = 0; i < 20; i++) await stepDay(w, { kind: 'rest' }, ruleDecisions, { fast: true })
  const played = scheduleRows(w, currentMonth(w)).filter(r => r.past && r.result)
  expect(played.length).toBeGreaterThan(3)
  expect(played.every(r => r.appearance === '결장' && !r.record)).toBe(true)
  expect(clubLog(w)).toEqual([])
  expect(stintLog(w)).toEqual([])
})
