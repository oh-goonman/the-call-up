import { expect, test } from 'vitest'
import { dueTournament, nationsFor, selectRosters } from '../../src/career/intl/roster'
import { HITTER_SLOTS, PITCHER_COUNT } from '../../src/career/rules'
import { TEAMS } from '../../src/data/teams'
import { newWorld } from './fixtures'

const offseason = (year: number, week: number) => { const w = newWorld(1); w.phase = 'offseason'; w.year = year; w.offseasonWeek = week; return w }

test('열리는 해와 주', () => {
  expect(dueTournament(offseason(2027, 1))).toBe('premier12')
  expect(dueTournament(offseason(2031, 1))).toBe('premier12')
  expect(dueTournament(offseason(2029, 17))).toBe('wbc')
  expect(dueTournament(offseason(2028, 1))).toBeNull()
  expect(dueTournament(offseason(2027, 2))).toBeNull()
})

test('내 국적이 빠져 있으면 마지막 자리에', () => {
  expect(nationsFor('KOR', 'premier12')).toContain('CHN')
  expect(nationsFor('CAN', 'premier12')).toContain('CAN')
  expect(nationsFor('CAN', 'premier12')).not.toContain('CHN')
  expect(nationsFor('CAN', 'premier12')).toHaveLength(16)
})

test('모든 나라가 채워지고 프리미어12는 40인을 뺀다', () => {
  const w = offseason(2027, 1)
  const { rosters, temps } = selectRosters(w, 'premier12')
  const forty = new Set(TEAMS.flatMap(t => w.forty[t.id]))
  expect(Object.keys(rosters)).toHaveLength(16)
  for (const [nation, ids] of Object.entries(rosters)) {
    expect(ids).toHaveLength(HITTER_SLOTS.length + PITCHER_COUNT)
    expect(new Set(ids).size).toBe(ids.length)
    expect(ids.some(id => forty.has(id))).toBe(false)
    expect(ids.every(id => w.players[id].nationality === nation)).toBe(true)
    expect(ids.filter(id => w.players[id].position === 'P')).toHaveLength(PITCHER_COUNT)
  }
  for (const id of temps) expect(w.status[id]).toBeDefined()
})
