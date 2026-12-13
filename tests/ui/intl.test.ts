import { expect, test } from 'vitest'
import { NATIONALITY_WEIGHTS, type Nationality } from '../../src/data/teams'
import { flagUrl } from '../../src/ui/emblem'
import { createTournament } from '../../src/career/intl/tournament'
import { emptyStat } from '../../src/career/world'
import { intlHeader, saveSummary } from '../../src/ui/format'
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

test('대회 중 저장 정보의 소속은 대표팀이다', () => {
  const w = newWorld(1)
  const club = saveSummary(w)
  expect(club.nation).toBeNull()
  createTournament(Object.assign(w, { phase: 'offseason' as const, offseasonWeek: 1 }), 'premier12')
  expect(saveSummary(w).team).toBe(club.team) // 참가를 정하기 전에는 구단
  w.intl!.stage = 'play'
  expect(saveSummary(w)).toMatchObject({ nation: 'KOR', team: '한국 대표팀' })
})

test('대표팀 국기 주소는 나라마다 다르다', () => {
  expect(flagUrl('KOR')).toBe('https://flagcdn.com/kr.svg')
  const urls = Object.keys(NATIONALITY_WEIGHTS).map(n => flagUrl(n as Nationality))
  expect(urls.every(u => /\/[a-z]{2}\.svg$/.test(u))).toBe(true)
  expect(new Set(urls).size).toBe(urls.length)
})
