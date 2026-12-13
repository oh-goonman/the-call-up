import { expect, test } from 'vitest'
import { createTournament, endTournament, playIntlDay } from '../../src/career/intl/tournament'
import { rosterProblems } from '../../src/career/roster'
import type { World } from '../../src/career/world'
import { fromJson, toJson } from '../../src/save'
import { newWorld } from './fixtures'

const start = () => { const w = newWorld(1); w.phase = 'offseason'; w.year = 2027; w.offseasonWeek = 1; createTournament(w, 'premier12'); w.intl!.stage = 'play'; return w }
const finish = (w: World) => { while (!playIntlDay(w).finished); }

test('5일 만에 우승팀이 정해지고 시즌 기록은 그대로다', () => {
  const w = start()
  const before = JSON.stringify([w.stats, w.standings, w.me.splits, w.me.log])
  finish(w)
  expect(w.intl!.games.map(d => d.length)).toEqual([4, 4, 4, 2, 1])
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
  expect(ids.some(id => w.status[id].fatigue > 0)).toBe(true)
  endTournament(w)
  expect(ids.filter(id => w.status[id].fatigue > 0 || w.status[id].availableFromDay > w.dayIndex)).toEqual([])
})
