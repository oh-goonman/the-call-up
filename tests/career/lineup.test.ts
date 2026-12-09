import { buildSide, buildSideFrom, REST_FATIGUE } from '../../src/career/lineup'
import { clubKey, type World } from '../../src/career/world'
import { canPlayAt, simulateGame } from '../../src/sim/game'
import { validatePlan } from '../../src/sim/plan'
import { createRng } from '../../src/sim/rng'
import { indoor } from '../sim/fixtures'
import { newWorld } from './fixtures'

const ids = (w: World, team: string, level = 'MLB' as const) => w.clubs[clubKey(team, level)]
const hurt = (w: World, id: string, daysLeft = 10) => {
  w.status[id].injury = { name: '테스트', daysLeft, spec: { name: '테스트', severity: 'minor', minDays: 1, maxDays: 20 } }
}
const hitters = (w: World, team: string) => ids(w, team).filter(id => w.players[id].position !== 'P')
const pitchers = (w: World, team: string) => ids(w, team).filter(id => w.players[id].position === 'P')

function checkSide(w: World, team: string, day = 0) {
  const side = buildSide(w, team, 'MLB', day)
  expect(side.lineup).toHaveLength(9)
  expect(new Set(side.lineup.map(s => s.player.id)).size).toBe(9)
  expect(new Set(side.lineup.map(s => s.position)).size).toBe(9)
  expect(side.startingPitcher.position).toBe('P')
  return side
}

test('건강한 구단: 9명, 모두 가능 포지션, 선발은 로테이션 안, validatePlan 통과', () => {
  const w = newWorld(1)
  const side = checkSide(w, 'LAD')
  for (const s of side.lineup) expect(s.position === 'C' ? canPlayAt(s.player, 'C') : canPlayAt(s.player, s.position)).toBe(true)
  const rotation = pitchers(w, 'LAD').sort((a, b) => w.players[b].pitch!.stamina - w.players[a].pitch!.stamina).slice(0, 5)
  expect(rotation).toContain(side.startingPitcher.id)
  const roster = { lineupIds: side.lineup.map(s => s.player.id), benchIds: side.bench.map(p => p.id), availableRelieverIds: side.bullpen.map(p => p.id) }
  expect(validatePlan(side.plan, roster)).not.toBeNull()
  expect(side.bullpen.length).toBeLessThanOrEqual(9)
})
test('(RF1) 포수가 모두 부상이어도 9명 라인업이 만들어지고 C 자리가 채워진다', () => {
  const w = newWorld(1)
  for (const id of hitters(w, 'LAD')) if (w.players[id].position === 'C') hurt(w, id)
  const side = checkSide(w, 'LAD')
  expect(side.lineup.some(s => s.position === 'C')).toBe(true)
  expect(side.lineup.every(s => !w.status[s.player.id].injury)).toBe(true)
})
test('(RF1) 투수가 모두 부상이어도 선발 1명이 정해진다', () => {
  const w = newWorld(1)
  pitchers(w, 'LAD').forEach((id, i) => hurt(w, id, 5 + i))
  const side = checkSide(w, 'LAD')
  expect(side.startingPitcher.id).toBe(pitchers(w, 'LAD').reduce((a, b) => (w.status[b].injury!.daysLeft < w.status[a].injury!.daysLeft ? b : a)))
  expect(side.bullpen).toEqual([])
})
test('(RF1) 야수가 9명 미만으로 건강해도 부상자로 채워 9명', () => {
  const w = newWorld(1)
  hitters(w, 'LAD').slice(0, 8).forEach(id => hurt(w, id))
  expect(checkSide(w, 'LAD').lineup).toHaveLength(9)
})
test('(RF1) 피로 90 이상 선수는 다른 선수가 있으면 제외된다', () => {
  const w = newWorld(1)
  const first = checkSide(w, 'LAD').lineup[0].player.id
  w.status[first].fatigue = REST_FATIGUE
  expect(checkSide(w, 'LAD').lineup.map(s => s.player.id)).not.toContain(first)
})
test('연속 10일 로테이션: 선발이 5명을 돌아가며 나오고 4일 안에 같은 선수가 나오지 않는다', () => {
  const w = newWorld(1)
  const starters: string[] = []
  for (let day = 0; day < 10; day++) {
    const s = buildSide(w, 'LAD', 'MLB', day).startingPitcher.id
    starters.push(s); w.status[s].availableFromDay = day + 5; w.status[s].lastStartDay = day
  }
  expect(new Set(starters).size).toBe(5)
  for (let i = 0; i < 10; i++) for (let j = i + 1; j < Math.min(i + 5, 10); j++) expect(starters[i]).not.toBe(starters[j])
})
test('buildSide 결과로 경기를 시뮬레이션해도 끝난다(부상 다수여도)', () => {
  const w = newWorld(1)
  for (const team of ['LAD', 'SF']) {
    hitters(w, team).slice(0, 6).forEach(id => hurt(w, id)); pitchers(w, team).slice(0, 8).forEach(id => hurt(w, id))
  }
  const r = createRng(3)
  for (let i = 0; i < 20; i++) {
    const g = simulateGame({ home: buildSide(w, 'LAD', 'MLB', i), away: buildSide(w, 'SF', 'MLB', i), weather: indoor, postseason: false }, r)
    expect(g.homeRuns).not.toBe(g.awayRuns)
  }
})
test('내 선수가 포지션 최고이고 건강하면 선발 라인업에 있다', () => {
  const w = newWorld(1)
  const me = w.players[w.me.playerId]
  w.players[me.id] = { ...me, bat: { contact: 99, power: 99, eye: 99, speed: 99, fielding: 99, arm: 99 } }
  const side = buildSide(w, w.me.teamId, w.me.level, 0)
  expect(side.lineup.map(s => s.player.id)).toContain(me.id)
})
test('buildSideFrom: 임의의 선수 목록(올스타 등)으로도 만들 수 있다', () => {
  const w = newWorld(1)
  const side = buildSideFrom(w, [...ids(w, 'LAD'), ...ids(w, 'SF')], 'ALL', 0)
  expect(side.lineup).toHaveLength(9); expect(side.teamId).toBe('ALL')
})
