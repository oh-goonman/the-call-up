import { expect, test } from 'vitest'
import { createCareer } from '../../../src/career/late-entry'
import { fastForward, stepDay } from '../../../src/career/career'
import { ruleDecisions } from '../../../src/career/decisions'
import { dateOfDay } from '../../../src/career/schedule'
import { openDay, weekDate } from '../../../src/career/agenda'
import { OFFSEASON } from '../../../src/career/rules'
import { clubKey } from '../../../src/career/world'
import { clubSize, hitterInput, nextWeek } from '../../support/career'

test('드래프트 입단은 올스타전 뒤 7월에 합류하고, 그 전의 기록은 없다', async () => {
  const w = await createCareer({ seed: 1, me: { ...hitterInput, nationality: 'USA' } })
  const id = w.me.playerId, mine = w.clubs[clubKey(w.me.teamId, w.me.level)]
  expect(w.me.entry.kind).toBe('draft')
  expect(w.schedule[w.dayIndex - 1].kind).toBe('allstar')
  expect(dateOfDay(w.dayIndex).month).toBe(7)
  expect(w.me.freeAgent).toBe(false)
  expect(mine).toContain(id); expect(mine).toHaveLength(clubSize(w.me.level))
  expect(w.stats[id]).toBeUndefined()
  expect(w.status[id]).toMatchObject({ injury: null, il: null, fatigue: 0, mlbDays: 0, proSeasons: 0 })
  const all = [...Object.values(w.clubs).flat(), ...w.freeAgents]
  expect(new Set(all).size).toBe(all.length); expect(all.sort()).toEqual(Object.keys(w.players).sort())
  expect(w.standings[clubKey(w.me.teamId, 'MLB')].w).toBeGreaterThan(30) // 리그는 이미 진행됐다
  expect(w.news).toHaveLength(1); expect(w.news[0].text).toContain('지명')

  await stepDay(w, { kind: 'rest' }, ruleDecisions)
  for (let i = 0; i < 40 && w.phase !== 'offseason'; i++) await fastForward(w, 'seasonEnd', ruleDecisions)
  expect(w.phase).toBe('offseason'); expect(w.me.seasons).toHaveLength(1)
}, 240_000)

test.each([
  ['intl', hitterInput],
  ['posting', { ...hitterInput, age: 26, route: 'posting' as const }],
  ['overseas', { ...hitterInput, nationality: 'USA' as const, age: 30, route: 'overseas' as const, league: 'kbo' as const }],
] as const)('%s 입단은 1월 비시즌에 시작해 캠프를 거쳐 개막한다', async (kind, me) => {
  const w = await createCareer({ seed: 1, me })
  expect(w.me.entry.kind).toBe(kind)
  expect([w.year, w.phase, w.offseasonWeek]).toEqual([2026, 'offseason', OFFSEASON.winter + 1])
  expect(weekDate(w.offseasonWeek)).toBe('1월 4주')
  expect(w.news).toHaveLength(1); expect(w.news[0]).toMatchObject({ year: 2026, week: w.offseasonWeek })
  if (kind === 'overseas') expect(w.news[0].text).toContain('KBO 출신 자유계약')
  // 입단 전의 겨울은 이미 지났다: FA 시장이 차 있고, 그동안 내 선수는 늙지도 바뀌지도 않는다
  expect(w.freeAgents.length).toBeGreaterThan(10)
  const myId = w.me.playerId, mine = w.clubs[clubKey(w.me.teamId, w.me.level)]
  expect(w.players[myId].age).toBe(me.age)
  expect(mine).toContain(myId); expect(mine).toHaveLength(clubSize(w.me.level))
  expect(w.status[myId].minorContract!.entryYear).toBe(2027)
  if (w.me.level === 'MLB') { expect(w.forty[w.me.teamId]).toContain(myId); expect(w.status[myId].contract!.yearsLeft).toBeGreaterThan(0) }
  expect(w.forty[w.me.teamId].length).toBeLessThanOrEqual(40)

  w.me.debut = true // 만들기 화면이 켠다
  const morning = await openDay(w, ruleDecisions)
  expect(morning.items.map(i => i.ref)).toEqual(expect.arrayContaining(['debut', 'number']))
  expect(morning.items.at(-1)!.kind).toBe('week')

  for (let i = 0; i < 12 && w.phase === 'offseason'; i++) await nextWeek(w, ruleDecisions)
  expect([w.year, w.phase, w.dayIndex]).toEqual([2027, 'season', 0])
  const id = w.me.playerId
  expect(w.clubs[clubKey(w.me.teamId, w.me.level)]).toContain(id)
  expect(w.me.seasons).toHaveLength(0)
  const all = [...Object.values(w.clubs).flat(), ...w.freeAgents]
  expect(new Set(all).size).toBe(all.length); expect(all.sort()).toEqual(Object.keys(w.players).sort())
  for (let i = 0; i < 40 && w.phase !== 'offseason'; i++) await fastForward(w, 'seasonEnd', ruleDecisions)
  expect(w.me.seasons.map(s => s.year)).toEqual([2027])
}, 240_000)
