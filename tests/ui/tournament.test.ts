import { expect, test } from 'vitest'
import { createTournament, playIntlDay } from '../../src/career/intl/tournament'
import { createAfl, playAflDay, selectAfl } from '../../src/career/afl'
import { AFL } from '../../src/career/rules'
import { aflTable, intlGroups, intlRosterRows, intlScheduleRows } from '../../src/ui/tournament'
import { newWorld } from '../career/fixtures'

const start = () => { const w = newWorld(1); Object.assign(w, { phase: 'offseason', year: 2029, offseasonWeek: 17 }); createTournament(w, 'wbc'); w.intl!.stage = 'play'; return w }

test('대표팀 선수단: 내 나라 명단', () => {
  const w = start()
  const rows = intlRosterRows(w)
  expect(rows).toHaveLength(w.intl!.rosters.KOR!.length)
  expect(rows.every(r => r.name && r.position && r.team)).toBe(true)
})

test('대표팀 일정: 여덟 줄, 치른 경기는 결과가 있고 앞 경기는 미정', () => {
  const w = start()
  let rows = intlScheduleRows(w)
  expect(rows.map(r => r.round)).toEqual([...Array(5).fill('조별 리그'), '8강', '4강', '결승'])
  expect(rows[0]).toMatchObject({ date: '3월 8일', today: true, result: '' })
  expect(rows[5].opponent).toBeNull()
  playIntlDay(w)
  rows = intlScheduleRows(w)
  expect(rows[0].result).toMatch(/^[승패] \d+:\d+$/)
  expect(rows[1].today).toBe(true)
})

test('대표팀 순위: 조 네 개, 승패를 센다', () => {
  const w = start()
  playIntlDay(w)
  const groups = intlGroups(w)
  expect(groups).toHaveLength(4)
  expect(groups.map(g => g.length)).toEqual([5, 5, 5, 5])
  expect(groups.flat().reduce((n, r) => n + r.w, 0)).toBe(8)
  expect(groups.flat().reduce((n, r) => n + r.l, 0)).toBe(8)
})

test('대표팀 선수단: 구단 밖 선수는 리그나 무소속으로 적는다', () => {
  const w = start()
  const [temp, fa] = w.intl!.rosters.KOR!.filter(id => id !== w.me.playerId)
  w.intl!.temps = w.intl!.temps.filter(id => id !== fa)   // fa는 임시 선수가 아닌 무소속(리그 선수가 적은 나라는 명단 대부분이 임시 선수다)
  if (!w.intl!.temps.includes(temp)) w.intl!.temps.push(temp)
  for (const ids of Object.values(w.clubs)) for (const id of [temp, fa]) { const i = ids.indexOf(id); if (i >= 0) ids.splice(i, 1) }
  const rows = intlRosterRows(w)
  const team = (id: string) => rows.find(r => r.name === w.players[id].name)!.team
  expect(team(temp)).toBe('KBO')
  w.intl!.temps.splice(w.intl!.temps.indexOf(temp), 1)
  expect(intlRosterRows(w).find(r => r.name === w.players[fa].name)!.team).toBe('무소속')
})

test('AFL: 선수단·일정·순위 줄', () => {
  const w = newWorld(1); Object.assign(w, { phase: 'offseason', offseasonWeek: 0, dayIndex: 200 })
  const picks = selectAfl(w)
  if (!picks[w.me.teamId].includes(w.me.playerId)) picks[w.me.teamId].push(w.me.playerId)
  createAfl(w, picks); w.afl!.stage = 'play'
  expect(intlRosterRows(w).length).toBe(w.afl!.rosters[w.afl!.mine].length)
  expect(intlRosterRows(w).some(r => r.me)).toBe(true)
  let rows = intlScheduleRows(w)
  expect(rows).toHaveLength(AFL.games + 3)
  expect(rows[0]).toMatchObject({ date: '10월 3일', today: true, result: '' })
  expect(rows[AFL.games].round).toBe('1라운드')
  playAflDay(w)
  rows = intlScheduleRows(w)
  expect(rows[0].result).toMatch(/^[승패] \d+:\d+$/)
  expect(aflTable(w)).toHaveLength(6)
  expect(aflTable(w).reduce((n, r) => n + r.w, 0)).toBe(3)
})
