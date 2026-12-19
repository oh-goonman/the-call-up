import { expect, test } from 'vitest'
import { aiCampHurt } from '../../src/career/day'
import { ruleDecisions } from '../../src/career/decisions'
import { playPostseasonDay, seedPostseason, seriesGame } from '../../src/career/postseason'
import { finishCampWeek, openCamp, playCampDay } from '../../src/career/spring'
import { OFFSEASON } from '../../src/career/rules'
import { clubKey, type World } from '../../src/career/world'
import { LEVELS, TEAMS } from '../../src/data/teams'
import { newWorld, nextWeek } from './fixtures'

test('포스트시즌: 구장을 옮길 때와 라운드 사이에 하루를 쉰다', () => {
  const w = newWorld(1); w.postseason = seedPostseason(w); w.phase = 'postseason'
  const last = new Map<object, { day: number; home: string }>()
  let done = false, roundEnd = -9, moved = 0
  for (let day = 0; !done && day < 45; day++) {
    const before = w.postseason.series.map(s => ({ s, games: s.games, home: s.low ? seriesGame(s).home : '' }))
    done = playPostseasonDay(w).finished
    for (const { s, games, home } of before) {
      if (s.games === games) continue
      const prev = last.get(s)
      if (prev && prev.home !== home) { expect(day - prev.day).toBeGreaterThanOrEqual(2); moved++ }
      if (!prev) expect(day - roundEnd).toBeGreaterThanOrEqual(2)
      last.set(s, { day, home })
    }
    if (before.length !== w.postseason.series.length || done) roundEnd = day
  }
  expect(done).toBe(true); expect(moved).toBeGreaterThan(0)
})

const injured = (w: World, teamId: string) => LEVELS.flatMap(l => w.clubs[clubKey(teamId, l)]).filter(id => w.status[id].injury)

test('다른 구단도 캠프 한 주에 내 구단과 비슷하게(평균 0.4명 안팎) 다친다', () => {
  let n = 0
  for (let seed = 1; seed <= 4; seed++) {
    const w = newWorld(seed); w.phase = 'offseason'; w.offseasonWeek = OFFSEASON.camp
    aiCampHurt(w)
    expect(injured(w, w.me.teamId)).toEqual([])
    for (const t of TEAMS) for (const id of injured(w, t.id)) { expect(w.status[id].injury!.camp).toBe(true); n++ }
  }
  const perClub = n / 4 / (TEAMS.length - 1)
  expect(perClub).toBeGreaterThan(0.25); expect(perClub).toBeLessThan(0.6)
})

test('캠프 경기 부상: 내 구단에서만 생기고 캠프 주마다 회복이 앞당겨진다', () => {
  let mine = 0, mineHurt = false
  for (let seed = 1; seed <= 12; seed++) {
    const w = newWorld(seed); w.phase = 'offseason'; w.offseasonWeek = OFFSEASON.camp
    openCamp(w)
    for (let g = 0; g < OFFSEASON.springGames; g++) { playCampDay(w); w.me.campDay = g + 1 }
    for (const t of TEAMS) if (t.id !== w.me.teamId) expect(injured(w, t.id)).toEqual([])
    const hurt = injured(w, w.me.teamId)
    mine += hurt.length
    mineHurt ||= hurt.includes(w.me.playerId)
    const left = hurt.map(id => w.status[id].injury!.daysLeft)
    finishCampWeek(w)
    expect(TEAMS.some(t => t.id !== w.me.teamId && injured(w, t.id).length > 0)).toBe(true)
    hurt.forEach((id, i) => { const now = w.status[id].injury?.daysLeft ?? 0; expect(now).toBeLessThanOrEqual(Math.max(0, left[i] - 7)) })
  }
  expect(mine).toBeGreaterThan(0)
  expect(mine).toBeLessThan(12 * 4) // 캠프 한 주에 구단당 몇 명 수준
})

test('캠프에서 다친 내 선수는 부상 이력에 남는다', async () => {
  const w = newWorld(1); w.phase = 'offseason'; w.offseasonWeek = OFFSEASON.camp
  const me = w.me.playerId
  w.status[me].injury = { name: '햄스트링', daysLeft: 20, spec: { name: '햄스트링', minDays: 10, maxDays: 30 } as never, camp: true }
  w.me.injuries = [{ year: w.year, dayIndex: 0, name: '햄스트링', days: 0, open: true }]
  await nextWeek(w, ruleDecisions)
  expect(w.status[me].injury!.daysLeft).toBe(13)
  expect(w.me.injuries[0].days).toBe(7)
})
