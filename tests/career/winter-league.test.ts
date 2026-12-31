import { expect, test } from 'vitest'
import { aflBonus, aflOver, createAfl, createWinter, playAflDay, respondAfl, concludeAfl } from '../../src/career/afl'
import { LEAGUES, parseFallTeam } from '../../src/career/fall-leagues'
import { gameTeamName } from '../../src/career/box'
import { npcOf } from '../../src/npc/state'
import { AFL, WINTER } from '../../src/career/rules'
import { winterInvite, selectWinter } from '../../src/career/winter'
import { newWorld, pitcherInput } from '../support/career'

const ready = (seed = 1, patch = {}) => {
  const w = newWorld(seed, patch)
  w.me.level = 'AAA'
  w.status[w.me.playerId].injury = null
  return w
}

test('초청 대상: 메이저·AAA에서 풀타임이 아니었던 선수. 국적이 베네수엘라면 그 리그', () => {
  const w = ready()
  expect(winterInvite(w)).toEqual({ league: 'dom', blocked: null })
  w.players[w.me.playerId].nationality = 'VEN'
  expect(winterInvite(w)!.league).toBe('ven')
  w.me.longInjury = w.year
  expect(winterInvite(w)!.blocked).toBeTruthy()
  w.me.level = 'AA'
  expect(winterInvite(w)).toBeNull()
})

test.each(['dom', 'ven'] as const)('%s: 팀마다 투수와 모든 수비 자리가 있고 겹치는 선수가 없다', league => {
  for (const seed of [1, 2, 3]) for (const patch of [{}, pitcherInput]) {
    const w = ready(seed, patch), { rosters, mine } = selectWinter(w, league)
    expect(rosters).toHaveLength(LEAGUES[league].teams.length)
    expect(rosters[mine]).toContain(w.me.playerId)
    expect(new Set(rosters.flat()).size).toBe(rosters.flat().length)
    for (const r of rosters) for (const [pos, n] of Object.entries(WINTER.roster)) expect(r.filter(id => w.players[id].position === pos)).toHaveLength(n)
  }
})

test.each(['dom', 'ven'] as const)('%s: 정규 30경기 뒤 상위 4팀이 4강과 결승을 치른다', league => {
  const w = ready()
  const s = createWinter(w, league)
  s.stage = 'play'
  const n = LEAGUES[league].teams.length
  expect(s.games.every(d => d.length === n / 2 && new Set(d.flatMap(g => [g.home, g.away])).size === n)).toBe(true)
  while (!playAflDay(w).finished);
  expect(s.games).toHaveLength(AFL.games + 2)
  expect(s.games[AFL.games]).toHaveLength(2)
  expect(s.champion).not.toBeNull()
  expect(parseFallTeam(`${league}-1`)).toEqual({ key: league, team: 1 })
  expect(gameTeamName(`${league}-1`, 'MLB')).toBe(LEAGUES[league].teams[1])
})

test.each(['SS', 'CF', '1B', 'C'] as const)('윈터리그에서는 %s도 주전으로 뛴다', position => {
  for (const seed of [1, 2, 3]) {
    const w = ready(seed, { position }), s = createWinter(w, 'dom')
    s.stage = 'play'
    while (!playAflDay(w).finished);
    expect(s.stat.gs).toBeGreaterThan(AFL.games * 0.6)
  }
})

test('4강에 못 든 팀은 대진이 나오면 일정이 끝나고, 성적·피로·부상 위험이 남는다', () => {
  const w = ready()
  const s = createWinter(w, 'dom')
  s.stage = 'play'
  while (s.day < AFL.games) playAflDay(w)
  const playoff = s.games[AFL.games].flatMap(g => [g.home, g.away])
  s.mine = [0, 1, 2, 3, 4, 5].find(t => !playoff.includes(t))!
  expect(aflOver(w)).toBe(true)
  s.stat.bat = { ...s.stat.bat, ab: 100, h: 40 }
  concludeAfl(w)
  expect(w.afl).toBeUndefined()
  expect(w.me.afl!.at(-1)).toMatchObject({ league: 'dom', champion: false })
  expect(w.winterTired).toBe(true)
  expect(w.me.health!.risk!.at(-1)!.mult).toBe(WINTER.risk.mult)
  expect(aflBonus(w)).toBe(AFL.campBonus)
})

test('윈터리그는 거절해도 프런트 신뢰가 그대로다. AFL은 내려간다', () => {
  const w = ready(), trust = npcOf(w, 'front').trust
  createWinter(w, 'dom'); respondAfl(w, false)
  expect(npcOf(w, 'front').trust).toBe(trust)
  createAfl(w); respondAfl(w, false)
  expect(npcOf(w, 'front').trust).toBeLessThan(trust)
})
