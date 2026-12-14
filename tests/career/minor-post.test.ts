import { expect, test } from 'vitest'
import { stepDay, todaysGames } from '../../src/career/career'
import { ruleDecisions } from '../../src/career/decisions'
import type { CareerEvent } from '../../src/career/events'
import { minorStart, seedMinorPost } from '../../src/career/minor-post'
import { moveMe } from '../../src/career/offseason'
import { clubKey, emptyStat, type World } from '../../src/career/world'
import { dayHeader } from '../../src/ui/format'
import { recordTables } from '../../src/ui/records'
import { TEAMS, type Level } from '../../src/data/teams'
import { newWorld } from './fixtures'

const at = (level: Level): World => { const w = newWorld(1); if (w.me.level !== level) moveMe(w, level); return w }
const record = (w: World, level: Level, id: string, win: number, loss: number) => { w.standings[clubKey(id, level)] = { w: win, l: loss, rs: 0, ra: 0 } }
const others = (w: World) => TEAMS.filter(t => t.id !== w.me.teamId)
const league = (id: string) => TEAMS.find(t => t.id === id)!.league
/** 내 팀이 1위, 나머지는 5할 */
const top = (w: World, level: Level) => { for (const t of TEAMS) record(w, level, t.id, 30, 30); record(w, level, w.me.teamId, 50, 10) }

test('포스트시즌은 그 레벨의 마지막 경기 다음다음 날 시작한다', () => {
  const w = at('ROK'), md = (l: Level) => { const d = w.schedule[minorStart(w, l)]; return `${d.month}/${d.dom}` }
  expect([md('ROK'), md('A'), md('A+'), md('AA'), md('AAA')]).toEqual(['8/5', '8/16', '8/16', '9/6', '9/20'])
})

test('루키는 성적 상위 4팀이 준결승 단판을 한다. 못 들면 아무것도 생기지 않는다', () => {
  const w = at('ROK'); top(w, 'ROK'); w.dayIndex = minorStart(w, 'ROK')
  expect(seedMinorPost(w)).toBe(true)
  expect(w.minorPost!.series.map(s => [s.round, s.need])).toEqual([['SF', 1], ['SF', 1]])
  expect(w.minorPost!.series[0].high).toBe(w.me.teamId)

  const out = at('ROK'); top(out, 'ROK'); record(out, 'ROK', out.me.teamId, 1, 59); out.dayIndex = minorStart(out, 'ROK')
  expect(seedMinorPost(out)).toBe(false); expect(out.minorPost).toBeUndefined()
})

test('더블A는 리그별 전·후반기 1위가 붙고, 둘 다 1위면 후반기 2위가 올라간다', () => {
  const w = at('AA'), me = w.me.teamId, rival = others(w).find(t => t.league === league(me))!.id
  top(w, 'AA'); record(w, 'AA', rival, 45, 15)
  w.half = {}
  for (const t of TEAMS) w.half[clubKey(t.id, 'AA')] = { w: 15, l: 15, rs: 0, ra: 0 }
  w.half[clubKey(me, 'AA')] = { w: 25, l: 5, rs: 0, ra: 0 } // 전반 25승, 후반 25승
  w.dayIndex = minorStart(w, 'AA')
  expect(seedMinorPost(w)).toBe(true)
  const mine = w.minorPost!.series.find(s => s.league === league(me))!
  expect([mine.high, mine.low, mine.need]).toEqual([me, rival, 2])
  expect(w.minorPost!.series).toHaveLength(2)
})

test('하루씩 치러 우승이나 탈락으로 끝난다. 정규시즌 순위와 경기 기록에는 들어가지 않는다', async () => {
  const w = at('ROK'); top(w, 'ROK'); w.dayIndex = minorStart(w, 'ROK') - 1
  const events: CareerEvent[] = [], step = async () => events.push(...(await stepDay(w, { kind: 'rest' }, ruleDecisions, { fast: true })).events)
  await step()
  expect(events.some(e => e.kind === 'postseason' && e.text.includes('루키'))).toBe(true)
  expect(todaysGames(w)).toHaveLength(1)
  const rok = () => JSON.stringify(TEAMS.map(t => w.standings[clubKey(t.id, 'ROK')]))
  const standings = rok(), logged = w.me.log?.length ?? 0
  for (let i = 0; i < 12 && !w.minorPost!.champion; i++) await step()
  expect(w.minorPost!.champion).toBeTruthy()
  expect(events.filter(e => /루키 포스트시즌 (우승|탈락)/.test(e.text))).toHaveLength(1)
  expect(rok()).toBe(standings)
  expect(w.me.log?.length ?? 0).toBe(logged)
  expect((w.me.postSplits ?? []).every(s => s.level === 'ROK')).toBe(true)
  expect(todaysGames(w)).toEqual([])
})

test('도중에 레벨을 옮기면 그 시리즈는 내 일정에서 빠진다', async () => {
  const w = at('ROK'); top(w, 'ROK'); w.dayIndex = minorStart(w, 'ROK'); seedMinorPost(w)
  moveMe(w, 'A')
  expect(todaysGames(w).filter(x => x.g.level === 'ROK')).toEqual([]) // 싱글A는 아직 정규시즌
  await stepDay(w, { kind: 'rest' }, ruleDecisions, { fast: true })
  expect(w.minorPost).toBeUndefined()
})

test('화면: 날짜 머리글과 기록의 레벨·우승 표시', () => {
  const w = at('AA'); top(w, 'AA'); w.dayIndex = minorStart(w, 'AA'); seedMinorPost(w)
  expect(dayHeader(w)).toContain('더블A 포스트시즌')
  w.minorPost!.told = true
  expect(dayHeader(w)).toContain('정규시즌')
  w.me.minorTitles = [{ year: w.year, teamId: w.me.teamId, level: 'AA' }]
  w.me.postSplits = [{ year: w.year, teamId: w.me.teamId, level: 'AA', stat: emptyStat() }]
  const t = recordTables(w)
  expect(t.post[0][2]).toBe('더블A')
  expect(t.titles).toEqual([`${w.year}년 더블A 우승`])
})

test('시즌이 끝날 때까지 안 끝난 시리즈는 마저 치르고 메이저 포스트시즌으로 넘어간다', async () => {
  const w = at('ROK'); top(w, 'ROK'); w.dayIndex = minorStart(w, 'ROK'); seedMinorPost(w)
  w.dayIndex = w.schedule.length - 1
  await stepDay(w, { kind: 'rest' }, ruleDecisions, { fast: true })
  expect(w.phase).toBe('postseason')
  expect(w.minorPost!.champion).toBeTruthy()
})
