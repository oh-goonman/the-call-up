import { expect, test } from 'vitest'
import { createTournament } from '../../src/career/intl/tournament'
import { emptyStat } from '../../src/career/world'
import { intlHeader } from '../../src/ui/format'
import { recordTables } from '../../src/ui/records'
import { newWorld } from '../career/fixtures'

test('대회 제목과 국제전 기록 줄', () => {
  const w = newWorld(1)
  expect(intlHeader(w)).toBeNull()
  expect(recordTables(w).intl).toEqual([])
  w.me.intl = [{ year: 2027, kind: 'premier12', nation: 'KOR', result: 'runnerUp', stat: emptyStat() }]
  const row = recordTables(w).intl[0]
  expect(row.slice(0, 4)).toEqual([2027, '프리미어12', '한국', '준우승'])
  expect(row).toHaveLength(4 + recordTables(w).head.length)
  createTournament(Object.assign(w, { phase: 'offseason' as const, offseasonWeek: 1 }), 'premier12')
  w.intl!.stage = 'play'; w.intl!.day = 2
  expect(intlHeader(w)).toBe('11월 12일 · 프리미어12 · 3일차')
  expect(intlHeader(w, 0)).toBe('11월 10일 · 프리미어12 · 1일차')
  w.intl!.kind = 'wbc'
  expect(intlHeader(w)).toBe('3월 10일 · WBC · 3일차')
})
