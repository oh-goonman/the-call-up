import { expect, it } from 'vitest'
import { welcomeOf } from '../../../src/career/debut'
import { recordGame, stintLog } from '../../../src/career/form'
import { buildSide } from '../../../src/career/lineup'
import { moveMe } from '../../../src/career/offseason'
import { rosterProblems } from '../../../src/career/roster'
import { callSpotStarters, returnSpotStarters } from '../../../src/career/spot-start'
import { clubKey } from '../../../src/career/world'
import { newWorld, pitcherInput, playedLog } from '../../support/career'

it('쉰 선발이 없는 마이너 클럽은 아래 레벨 선발을 올려 쓰고 다음에 돌려놓는다', () => {
  const w = newWorld(1), team = w.me.teamId, key = clubKey(team, 'AAA')
  const day = w.schedule.findIndex(d => d.games.some(g => g.level === 'AAA' && (g.home === team || g.away === team)))
  w.dayIndex = day
  const arms = w.clubs[key].filter(x => w.players[x].position === 'P')
  for (const x of arms) w.status[x].availableFromDay = 999
  w.pen = { [key]: { roles: Object.fromEntries(arms.slice(5).map(x => [x, 'middle'])) } } as never
  const before = [...w.clubs[key]].sort()
  const call = callSpotStarters(w).find(c => c.team === team && c.to === 'AAA')!
  expect(call).toBeDefined()
  expect(buildSide(w, team, 'AAA', day).startingPitcher.id).toBe(call.up)
  expect(rosterProblems(w)).toEqual([])
  returnSpotStarters(w)
  expect([...w.clubs[key]].sort()).toEqual(before)
  expect(w.spot).toBeUndefined()
})

it('내 선수가 임시로 올라갔다 와도 면담이 잡히지 않고 연속 기록과 보직이 그대로다', () => {
  const w = newWorld(1, pitcherInput), me = w.me.playerId, team = w.me.teamId
  moveMe(w, 'AA')
  const low = clubKey(team, 'AA'), top = clubKey(team, 'AAA')
  w.dayIndex = w.schedule.findIndex(d => d.games.some(g => g.level === 'AAA' && (g.home === team || g.away === team)))
  w.me.metTeam = team
  w.me.role = { role: 'ready', plan: 'play', teamId: team, level: 'AA', year: w.year }
  playedLog(w, 10)
  const pens = { [low]: { year: w.year, day: 0, roles: {}, prev: {} }, [top]: { year: w.year, day: 0, roles: {}, prev: {} } }
  for (const [key, pen] of Object.entries(pens)) {
    const arms = w.clubs[key].filter(x => w.players[x].position === 'P' && x !== me)
    pen.roles = Object.fromEntries(arms.slice(5).map(x => [x, 'middle']))
  }
  w.pen = pens as never
  for (const x of w.clubs[top]) w.status[x].availableFromDay = 999
  for (const x of w.clubs[low]) if (x !== me) w.status[x].availableFromDay = 999
  w.players[me].pitch!.stamina = 80
  const saved = structuredClone(w.pen)
  const call = callSpotStarters(w).find(c => c.team === team && c.to === 'AAA')!
  expect(call.up).toBe(me)
  w.me.level = 'AAA'
  expect(welcomeOf(w)).toBeNull()
  recordGame(w, { dayIndex: w.dayIndex, myGame: { level: 'AAA', home: team, away: team, homeRuns: 0, awayRuns: 0, played: true, started: true, slot: null, role: 'SP', bat: null, pitch: null }, myGame2: undefined } as never)
  returnSpotStarters(w)
  w.me.level = 'AA'
  expect(stintLog(w)).toHaveLength(10)
  expect(w.pen).toEqual(saved)
  expect(welcomeOf(w)).toBeNull()
})
