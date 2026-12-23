import { expect, test } from 'vitest'
import { TEAMS } from '../../src/data/teams'
import { addNews, type Talk } from '../../src/career/world'
import { LOGO_ID, TEAM_COLOR } from '../../src/ui/emblem'
import { contractItems, dayRows, markRead, unread, unreadTabs } from '../../src/ui/format'
import { newWorld } from '../career/fixtures'

test('새 소식 수를 탭별로 세고, 본 탭의 것만 지운다', () => {
  const w = newWorld(1)
  for (const tab of ['market', 'office'] as const) markRead(w, 'inbox', tab)
  expect(unread(w)).toEqual({ inbox: 0, day: 0 })
  addNews(w, '이적', 'transfer'); addNews(w, '재계약', 'transfer', true); addNews(w, '부상', 'mine'); addNews(w, '통보', 'office'); addNews(w, '호수비를 펼쳤습니다')
  expect(unread(w)).toEqual({ inbox: 3, day: 0 }) // 탭이 없는 소식은 세지 않는다
  expect(unreadTabs(w)).toEqual({ market: 2, office: 1, club: 0 })
  expect(markRead(w, 'inbox', 'market')).toBe(true)
  expect(unreadTabs(w)).toEqual({ market: 0, office: 1, club: 0 })
  expect(unread(w).inbox).toBe(1)
  expect(markRead(w, 'inbox', 'market')).toBe(false)
  expect(markRead(w, 'market', 'market')).toBe(false) // 이적시장 화면에는 소식이 없다
  expect(markRead(w, 'agent', 'market')).toBe(false)
})

test('하루 뱃지는 답해야 하는 제안과 선택의 수', () => {
  const w = newWorld(1)
  const talk = (state: Talk['state']) => ({ state }) as Talk
  w.me.talks = [talk('open'), talk('final'), talk('agreed'), talk('failed')]
  w.me.choice = { kind: 'qo' }
  expect(unread(w).day).toBe(3)
  w.me.retired = true
  expect(unread(w).day).toBe(0)
})

test('하루 화면의 계약 목록: 답할 수 있는 협상과 선택, 지금 처리 중인 일정 항목은 뺀다', () => {
  const w = newWorld(1)
  const talk = (teamId: string, state: Talk['state']) => ({ kind: 'fa', teamId, round: 0, state, terms: { years: 1, salaryK: 1000 }, history: [], deadlineWeek: null }) as Talk
  w.me.talks = [talk('HOU', 'open'), talk('NYY', 'final'), talk('BOS', 'failed')]
  w.me.choice = { kind: 'qo' }
  expect(contractItems(w).map(x => [x.key, x.tag])).toEqual([['talk:HOU', '협상'], ['talk:NYY', '합의'], ['choice', '선택']])
  // 첫 제안이 지금 일정 항목이면 그것만 빠지고, 대기 중인 항목의 제안은 남아 눌러 볼 수 있다
  const item = (teamId: string, n: number) => ({ id: `talk:${n}`, kind: 'talk' as const, title: '계약', text: '', done: false, ref: `${w.year}:${teamId}:fa:0` })
  w.agenda = { year: w.year, dayIndex: w.dayIndex, stage: 'morning', planned: true, items: [item('HOU', 0), item('NYY', 1)], action: null, call: null, side: null, report: null }
  expect(contractItems(w).map(x => x.key)).toEqual(['talk:NYY', 'choice'])
  // '나중에'로 끝낸 항목의 제안은 다시 목록에 온다
  w.agenda.items[0].done = true; w.agenda.items[1].done = true
  expect(contractItems(w).map(x => x.key)).toEqual(['talk:HOU', 'talk:NYY', 'choice'])
  w.me.retired = true
  expect(contractItems(w)).toEqual([])
})

test('하루 일정 목록은 한 줄로: 제안 하나는 한 번만, 계약은 맨 앞의 계약 항목 뒤에 붙는다', () => {
  const w = newWorld(1)
  const talk = (teamId: string) => ({ kind: 'fa', teamId, round: 0, state: 'open', terms: { years: 1, salaryK: 1000 }, history: [], deadlineWeek: null }) as Talk
  w.me.talks = [talk('HOU'), talk('NYY')]
  const item = (id: string, kind: 'talk' | 'training', ref?: string) => ({ id, kind, title: kind === 'talk' ? '계약' : '훈련', text: '', done: false, ...(ref && { ref }) })
  const items = [item('a', 'talk', `${w.year}:HOU:fa:0`), item('b', 'talk', `${w.year}:NYY:fa:0`), item('c', 'training')]
  w.agenda = { year: w.year, dayIndex: w.dayIndex, stage: 'morning', planned: true, items, action: null, call: null, side: null, report: null }
  const rows = () => dayRows(w, items).map(r => ('item' in r ? r.item.id : r.key))
  expect(rows()).toEqual(['a', 'talk:NYY', 'c'])
  expect(dayRows(w, items)[0].label).toContain('FA 계약')
  // '나중에'로 넘긴 제안은 완료 줄 대신 계약 줄로 한 번만
  items[0].done = true; items[1].done = true
  expect(rows()).toEqual(['talk:HOU', 'talk:NYY', 'c'])
  // 끝난 협상은 다시 완료 항목으로 남는다
  w.me.talks = []
  expect(rows()).toEqual(['a', 'b', 'c'])
})

test('30개 구단 모두 로고 번호(겹치지 않게)와 대체 색이 있다', () => {
  expect(TEAMS.filter(t => !TEAM_COLOR[t.id])).toEqual([])
  expect(new Set(TEAMS.map(t => LOGO_ID[t.id]).filter(Boolean)).size).toBe(30)
})
