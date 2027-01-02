import { eventOver } from '../../../src/career/event-day'
import { respondIntl } from '../../../src/career/intl/offseason'
import { campOf } from '../../../src/career/spring'
import { expect, test } from 'vitest'
import { createTournament, endTournament, playIntlDay } from '../../../src/career/intl/tournament'
import { rosterProblems } from '../../../src/career/roster'
import type { World } from '../../../src/career/world'
import { fromJson, toJson } from '../../../src/save'
import { newWorld } from '../../support/career'

const start = () => { const w = newWorld(1); w.phase = 'offseason'; w.year = 2027; w.offseasonWeek = 1; createTournament(w, 'premier12'); w.intl!.stage = 'play'; return w }
const finish = (w: World) => { while (!playIntlDay(w).finished); }

test('10일 만에 우승팀이 정해지고 시즌 기록은 그대로다', () => {
  const w = start()
  const before = JSON.stringify([w.stats, w.standings, w.me.splits, w.me.log])
  finish(w)
  expect(w.intl!.games.map(d => d.length)).toEqual([8, 8, 8, 4, 4, 4, 2, 2, 2, 1])
  expect(w.intl!.champion).not.toBeNull()
  expect(JSON.stringify([w.stats, w.standings, w.me.splits, w.me.log])).toBe(before)
})

test('끝나면 임시 선수와 상태가 지워지고 기록이 남는다', () => {
  const w = start(); const temps = [...w.intl!.temps]
  const joined = Object.values(w.intl!.rosters).some(ids => ids.includes(w.me.playerId))
  expect(rosterProblems(w)).toEqual([])
  finish(w); endTournament(w)
  expect(w.intl).toBeUndefined()
  for (const id of temps) { expect(w.players[id]).toBeUndefined(); expect(w.status[id]).toBeUndefined() }
  expect(w.me.intl ?? []).toHaveLength(joined ? 1 : 0)
  expect(rosterProblems(w)).toEqual([])
})

test('같은 시드는 같은 결과', () => {
  const a = start(), b = start(); finish(a); finish(b)
  expect(a.intl!.games).toEqual(b.intl!.games)
})

test('저장하고 열어도 이어진다', () => {
  const w = start(); playIntlDay(w)
  const r = fromJson(toJson(w))
  expect(r.ok && r.world.intl!.day).toBe(1)
  if (r.ok) { finish(r.world); finish(w); expect(r.world.intl!.games).toEqual(w.intl!.games) }
})

test('내 선수의 국제전 성적이 따로 쌓인다', () => {
  const w = newWorld(1); w.phase = 'offseason'; w.offseasonWeek = 1
  Object.assign(w.players[w.me.playerId].bat, { contact: 99, power: 99, eye: 99, speed: 99, fielding: 99, arm: 99 })
  for (const k of Object.keys(w.forty)) w.forty[k] = w.forty[k].filter(id => id !== w.me.playerId)
  createTournament(w, 'premier12'); w.intl!.stage = 'play'
  finish(w)
  expect(w.intl!.stat.g).toBeGreaterThanOrEqual(3)
  expect(w.intl!.stat.bat.pa).toBeGreaterThan(0)
})

test('대회가 끝나면 대표 선수의 피로와 등판 간격이 남지 않는다', () => {
  const w = start()
  const ids = Object.values(w.intl!.rosters).flat().filter(id => !w.intl!.temps.includes(id))
  finish(w)
  Object.assign(w.status[ids[0]], { fatigue: 30, availableFromDay: w.dayIndex + 3 })   // 결승 대진에 따라 실제 선수의 피로가 다 풀릴 수 있어 직접 남긴다
  endTournament(w)
  expect(ids.filter(id => w.status[id].fatigue > 0 || w.status[id].availableFromDay > w.dayIndex)).toEqual([])
})

test('WBC는 20개국 네 조, 조별 5일 뒤 8강·4강·결승이고 쉬는 날은 탈락이 아니다', () => {
  const w = newWorld(1); w.phase = 'offseason'; w.year = 2029; w.offseasonWeek = 17
  const s = createTournament(w, 'wbc'); s.stage = 'play'
  expect(s.groups.map(g => g.length)).toEqual([5, 5, 5, 5])
  const mine = w.players[w.me.playerId].nationality, group = s.groups.find(g => g.includes(mine))!
  const bye = s.games.findIndex(day => !day.some(g => g.home === mine || g.away === mine))
  for (let i = 0; i < bye; i++) playIntlDay(w)
  expect(eventOver(w)).toBe(false)
  for (const n of group) expect(s.games.flat().filter(g => g.home === n || g.away === n)).toHaveLength(4)
  finish(w)
  expect(s.games.map(d => d.length)).toEqual([8, 8, 8, 8, 8, 4, 2, 1])
})

test('대회에 참가한 주는 소속팀 캠프에 없다', () => {
  const w = newWorld(1); w.phase = 'offseason'; w.year = 2029; w.offseasonWeek = 17
  expect(campOf(w)).not.toBeNull()
  createTournament(w, 'wbc'); respondIntl(w, true)
  expect(campOf(w)).toBeNull()
  w.offseasonWeek++
  expect(campOf(w)).not.toBeNull()
})

test('국가대표 경기는 조별 리그는 그 조의 구장, 그 뒤는 결선 구장에서 치른다', async () => {
  const { HOST_PARKS, HOST_ORDER, hostsOf } = await import('../../../src/data/event-parks')
  const { intlVenue } = await import('../../../src/career/intl/tournament')
  const w = start(), s = w.intl!, hosts = s.hosts!
  expect(hosts).toHaveLength(3); expect(hosts).not.toContain('USA') // 프리미어12는 미국 밖
  expect(hosts).toEqual(hostsOf(w.seed, 'premier12', w.year))
  // 조별 리그는 개최국 구장에서만, 네 조가 개최국 세 곳에 나뉜다
  const at = s.groups.map(g => intlVenue(w, s, g[0]))
  for (const p of at) expect(hosts.some(h => HOST_PARKS[h].includes(p))).toBe(true)
  expect(new Set(at.map(p => hosts.find(h => HOST_PARKS[h].includes(p)))).size).toBe(3)
  // 결선은 개최국 가운데 인프라가 가장 큰 나라의 대표 구장
  finish(w)
  const top = [...hosts].sort((a, b) => HOST_ORDER.indexOf(a) - HOST_ORDER.indexOf(b))[0]
  expect(intlVenue(w, w.intl!, w.intl!.groups[0][0])).toBe(HOST_PARKS[top][0])
  // WBC는 미국이 늘 개최국이라 결선은 미국
  expect(hostsOf(1, 'wbc', 2026)).toContain('USA')
  // 사진의 구장이 모두 어느 나라 구장에 있다
  const names = new Set(Object.values(HOST_PARKS).flat().map(p => p.name))
  for (const n of ['도쿄돔', '교세라돔 오사카', '반테린돔 나고야', '고척스카이돔', '타이베이돔', '타이중 인터콘티넨탈 구장', '타오위안 국제야구장', '톈무 야구장', '에스타디오 파나메리카노', '콜로소 델 파시피코', '히람 비손 스타디움']) expect(names.has(n)).toBe(true)
})
