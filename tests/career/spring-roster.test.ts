import { advanceWeek, rebalanceOrg } from '../../src/career/offseason'
import { rosterProblems } from '../../src/career/roster'
import { CORE_SLOTS, OFFSEASON, PITCHER_COUNT } from '../../src/career/rules'
import { campOf, playCampDay } from '../../src/career/spring'
import { campValue, cutCampDay, pickActive } from '../../src/career/spring-roster'
import { LEVELS, TEAMS } from '../../src/data/teams'
import { overall } from '../../src/career/overall'
import { clubKey, type World } from '../../src/career/world'
import { newWorld } from './fixtures'

function inCamp(seed = 1): World {
  const w = newWorld(seed)
  w.phase = 'offseason'; w.offseasonWeek = OFFSEASON.camp; w.aflDone = w.year
  w.forty[w.me.teamId].push(w.me.playerId)
  return w
}
function playWeek(w: World): void {
  for (let i = 0; i < OFFSEASON.springGames; i++) playCampDay(w)
  w.me.campDay = 0
}
const isP = (w: World, id: string) => w.players[id].position === 'P'
const decisions = { medical: async () => 'rest', front: async () => 'hold' } as never

test('첫 주에는 말소가 없고, 그 뒤 하루 한두 명씩 줄어 마지막에 30명이 남는다', () => {
  const w = inCamp()
  playWeek(w)
  expect(w.me.camp!.cut).toEqual([])
  const start = w.me.camp!.list.length
  for (w.offseasonWeek = OFFSEASON.camp + 1; w.offseasonWeek < OFFSEASON.weeks; w.offseasonWeek++) {
    for (let i = 0; i < OFFSEASON.springGames; i++) {
      const before = w.me.camp!.cut.length
      playCampDay(w)
      expect(w.me.camp!.cut.length - before).toBeLessThanOrEqual(2)
    }
    w.me.campDay = 0
  }
  const { list, cut } = w.me.camp!
  expect(list.length + cut.length).toBe(start)
  // 캠프 중 다친 선수는 명단에 남고 말소됐던 선수가 대신 올라오므로, 건강한 선수가 campKeep명이다
  expect(list.filter(id => !w.status[id].injury)).toHaveLength(OFFSEASON.campKeep)
  expect(list.filter(id => isP(w, id)).length).toBeGreaterThanOrEqual(PITCHER_COUNT)
  expect(list.filter(id => !isP(w, id) && w.players[id].position === 'C').length).toBeGreaterThanOrEqual(2)
})
test('캠프에 있는 선수가 다치면 말소한 같은 종류의 선수를 부른다', () => {
  const w = inCamp()
  playWeek(w); w.offseasonWeek++; playWeek(w)
  const hurt = w.me.camp!.list.find(id => isP(w, id) && id !== w.me.playerId)!
  w.status[hurt].injury = { name: '어깨 염좌', daysLeft: 30 } as never
  w.offseasonWeek = OFFSEASON.camp; w.me.campDay = 0
  const { recalled } = cutCampDay(w)
  expect(recalled).toHaveLength(1)
  expect(isP(w, recalled[0])).toBe(true)
  expect(w.me.camp!.list).toContain(recalled[0])
})
test('말소된 내 선수는 마이너 캠프로 간다', () => {
  const w = inCamp()
  const p = w.players[w.me.playerId]
  for (const k of Object.keys(p.bat) as (keyof typeof p.bat)[]) p.bat[k] = 1
  playWeek(w); w.offseasonWeek++; playWeek(w)
  for (w.offseasonWeek++; w.offseasonWeek < OFFSEASON.weeks; w.offseasonWeek++) playWeek(w)
  expect(w.me.camp!.cut).toContain(w.me.playerId)
  w.offseasonWeek = OFFSEASON.weeks - 1
  expect(campOf(w)).not.toBe('MLB')
})
test('26인은 투수 13명, 야수 13명이고 필수 자리를 채운다', () => {
  const w = inCamp()
  const ids = LEVELS.flatMap(l => w.clubs[clubKey(w.me.teamId, l)])
  const got = pickActive(w, ids, id => overall(w.players[id]))
  expect(got).toHaveLength(26)
  expect(got.filter(id => isP(w, id))).toHaveLength(13)
  for (const pos of CORE_SLOTS.filter(x => x !== 'DH')) expect(got.map(id => w.players[id].position)).toContain(pos)
  expect(campValue(w, got[0])).toBeGreaterThan(0)
})
test('개막 때 명단을 발표하고, 명단 규칙을 지키며, 내 선수는 한 단계까지만 움직인다', async () => {
  for (const seed of [1, 2, 3]) {
    const w = inCamp(seed)
    w.forty[w.me.teamId].pop()
    const from = LEVELS.indexOf(w.me.level)
    w.offseasonWeek = OFFSEASON.weeks - 1
    const events = await advanceWeek(w, decisions)
    expect(events.filter(e => e.roster).map(e => e.title)).toEqual(['개막 로스터 발표', '시즌 배정 발표'])
    expect(rosterProblems(w)).toEqual([])
    expect(Math.abs(LEVELS.indexOf(w.me.level) - from)).toBeLessThanOrEqual(1)
    expect(w.clubs[clubKey(w.me.teamId, w.me.level)]).toContain(w.me.playerId)
    for (const t of TEAMS) {
      const mlb = w.clubs[clubKey(t.id, 'MLB')].filter(id => w.status[id].il === null)
      expect([mlb.length, mlb.filter(id => isP(w, id)).length]).toEqual([26, 13])
    }
    expect(w.me.camp).toBeUndefined()
  }
})

test('개막 때 60일 IL에 오른 선수는 시즌 배정에서 마이너에 또 앉지 않는다', () => {
  const w = newWorld(), team = TEAMS.find(t => t.id !== w.me.teamId)!.id
  const aaa = w.clubs[clubKey(team, 'AAA')], id = aaa[0]
  w.clubs[clubKey(team, 'AAA')] = aaa.slice(1)
  w.clubs[clubKey(team, 'MLB')].push(id)
  w.status[id].il = { sinceDay: 0, minDays: 10, long: true }
  rebalanceOrg(w, team, { mlb: w.clubs[clubKey(team, 'MLB')].filter(x => w.status[x].il === null) })
  expect(LEVELS.flatMap(l => w.clubs[clubKey(team, l)]).filter(x => x === id)).toEqual([id])
})
