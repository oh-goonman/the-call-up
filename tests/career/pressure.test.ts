import { expect, test } from 'vitest'
import { pressureDelta } from '../../src/sim/pressure'
import { aiMentalStyle, mentalOf } from '../../src/career/style'
import { PRESS, tickPressure } from '../../src/career/pressure'
import { clubKey } from '../../src/career/world'
import { newWorld } from './fixtures'

test('부담감 효과: 압박은 깎고, 홀가분은 절반만 더한다', () => {
  expect(pressureDelta(undefined)).toBe(0)
  expect(pressureDelta(5)).toBeCloseTo(-3); expect(pressureDelta(-5)).toBeCloseTo(1.5)
})

test('AI 선수도 id에서 정해진 4축 멘탈을 가진다(분포·결정성)', () => {
  const ids = Array.from({ length: 4000 }, (_, i) => `p${i}`), count: Record<string, number> = {}
  for (const id of ids) count[aiMentalStyle(id)] = (count[aiMentalStyle(id)] ?? 0) + 1
  expect(count.steady / 4000).toBeGreaterThan(0.31); expect(count.steady / 4000).toBeLessThan(0.39)
  expect(count.streaky / 4000).toBeGreaterThan(0.16); expect(count.bigGame / 4000).toBeGreaterThan(0.16)
  const w = newWorld(1), ai = Object.keys(w.players).find(id => id !== w.me.playerId)!
  expect(mentalOf(w, ai)).toEqual(mentalOf(w, ai))
})

test('부담감: 포스트시즌에 올라가고(큰경기형은 덜), 메이저 구단 선수만 계산하며, 시간이 지나면 식는다', () => {
  const w = newWorld(1), team = w.me.teamId, mlb = w.clubs[clubKey(team, 'MLB')], minor = w.clubs[clubKey(team, 'AAA')]
  const [a, b] = mlb.filter(id => id !== w.me.playerId)
  w.phase = 'postseason'
  w.postseason = { seeds: { AL: [team], NL: [] }, round: 'DS', series: [], champion: null, eliminated: [] }
  for (const id of [a, b]) w.status[id].mlbDays = 400 // 신인 가산을 빼고 본다
  for (let i = 0; i < 30; i++) tickPressure(w)
  expect(w.status[a].press ?? 0).toBeGreaterThan(1)
  expect(minor.filter(id => id !== w.me.playerId).every(id => w.status[id].press === undefined)).toBe(true)
  w.postseason = null; w.phase = 'season'; w.dayIndex = 50
  for (let i = 0; i < 60; i++) tickPressure(w)
  expect(Math.abs(w.status[a].press ?? 0)).toBeLessThan(1.6)
  expect(PRESS.max).toBe(5)
})
