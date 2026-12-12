import { expect, test } from 'vitest'
import { TEAMS } from '../../src/data/teams'
import { addNews, type Talk } from '../../src/career/world'
import { LOGO_ID, TEAM_COLOR } from '../../src/ui/emblem'
import { markRead, unread } from '../../src/ui/format'
import { newWorld } from '../career/fixtures'

test('새 소식 수를 화면별로 세고, 본 화면의 것만 지운다', () => {
  const w = newWorld(1)
  markRead(w, 'inbox')
  expect(unread(w)).toEqual({ inbox: 0, market: 0, contract: 0 })
  addNews(w, '일반'); addNews(w, '이적', 'transfer')
  w.me.managerLog = [{ year: w.year, dayIndex: 0, text: '감독: 대사' }]
  expect(unread(w)).toEqual({ inbox: 2, market: 1, contract: 0 })
  expect(markRead(w, 'inbox')).toBe(true)
  expect(unread(w)).toEqual({ inbox: 0, market: 1, contract: 0 })
  expect(markRead(w, 'inbox')).toBe(false)
  expect(markRead(w, 'market')).toBe(true)
  expect(unread(w).market).toBe(0)
  expect(markRead(w, 'day')).toBe(false)
})

test('계약 뱃지는 답해야 하는 제안과 선택의 수', () => {
  const w = newWorld(1)
  const talk = (state: Talk['state']) => ({ state }) as Talk
  w.me.talks = [talk('open'), talk('final'), talk('agreed'), talk('failed')]
  w.me.choice = { kind: 'qo' }
  expect(unread(w).contract).toBe(3)
  w.me.retired = true
  expect(unread(w).contract).toBe(0)
})

test('30개 구단 모두 로고 번호(겹치지 않게)와 대체 색이 있다', () => {
  expect(TEAMS.filter(t => !TEAM_COLOR[t.id])).toEqual([])
  expect(new Set(TEAMS.map(t => LOGO_ID[t.id]).filter(Boolean)).size).toBe(30)
})
