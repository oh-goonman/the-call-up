import { expect, test } from 'vitest'
import { aflBonus, aflOver, createAfl, createWinter, playAflDay, respondAfl, concludeAfl } from '../../src/career/afl'
import { fallTeamId, LEAGUES, parseFallTeam } from '../../src/career/fall-leagues'
import { gameTeamName } from '../../src/career/box'
import { npcOf } from '../../src/npc/state'
import { AFL, INTL, WINTER } from '../../src/career/rules'
import { createTournament, poolDays } from '../../src/career/intl/tournament'
import { winterInvite, selectWinter, winterTerms, type WinterTerms } from '../../src/career/winter'
import { applyManagerCall, buildSideFrom, managerOptions } from '../../src/career/lineup'
import { emptyStat } from '../../src/career/world'
import { recordTables } from '../../src/ui/records'
import { eventNotice, eventStaff } from '../../src/career/event-staff'
import { asksFor } from '../../src/career/requests'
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
    do w.status[w.me.playerId].injury = null // 부상 운은 빼고 기용만 본다
    while (!playAflDay(w).finished)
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

const playing = (patch: Parameters<typeof ready>[1], terms?: WinterTerms, seed = 1) => {
  const w = ready(seed, patch), s = createWinter(w, 'dom')
  s.stage = 'play'
  if (terms) s.terms = terms
  return { w, s, id: w.me.playerId }
}

test('타자 조건: 올해 30일 넘게 다쳤으면 지명타자, 연습 포지션이 있으면 그 자리, 아니면 주 포지션', () => {
  const w = ready()
  expect(winterTerms(w)).toEqual({ pos: w.players[w.me.playerId].position, why: 'primary' })
  w.status[w.me.playerId].practice = ['3B']
  expect(winterTerms(w)).toEqual({ pos: '3B', why: 'practice' })
  w.me.injuries = [{ year: w.year, dayIndex: 10, name: '부상', days: WINTER.dhDays }]
  expect(winterTerms(w)).toEqual({ pos: 'DH', why: 'injury' })
})

test('투수 조건: 선발·불펜은 올해 등판으로 정하고, 어리거나 올해 다쳤으면 줄인다', () => {
  const w = ready(1, pitcherInput), p = w.players[w.me.playerId]
  p.age = 30
  expect(winterTerms(w)).toEqual({ role: 'RP', pitches: 30, gap: 2, outs: 60 })
  w.stats[p.id] = { ...emptyStat(), g: 20, gs: 18 }
  expect(winterTerms(w)).toEqual({ role: 'SP', pitches: 75, gap: 5, outs: 120 })
  p.age = WINTER.youngAge
  expect(winterTerms(w)).toEqual({ role: 'SP', pitches: 60, gap: 5, outs: 96, reduced: true })
})

test.each(['DH', '3B'] as const)('타자: %s 조건이면 뛰는 날은 그 자리에만 서고 여섯 경기에 하루 쉰다. 감독이 빼거나 넣을 수 없다', pos => {
  const { w, s, id } = playing({ position: 'SS' }, { pos, why: 'practice' })
  w.status[id].practice = ['3B']
  const skill = () => ({ ...w.players[id].posSkill! }), before = skill()
  const teamId = fallTeamId('dom', s.mine), ids = s.rosters[s.mine]
  let games = 0, started = 0
  while (s.day < AFL.games) {
    w.status[id].injury = null
    w.status[id].fatigue = 0
    const day = w.dayIndex + s.day, rest = s.day % WINTER.restEvery === WINTER.restEvery - 1
    const side = buildSideFrom(w, ids, teamId, day), spot = side.lineup.find(x => x.player.id === id)
    expect(spot?.position).toBe(rest ? undefined : pos)
    // 감독이 조건을 뒤집으려는 결정: 뛰는 날은 빼고, 쉬는 날은 넣는다
    const other = side.bench.find(p => p.position !== 'P')!
    const call = { swaps: [rest ? { outId: side.lineup[0].player.id, inId: id } : { outId: id, inId: other.id }], order: null, starterId: null, plan: null }
    expect(applyManagerCall(w, side, day, call, ids).lineup.find(x => x.player.id === id)?.position).toBe(spot?.position)
    const g = s.stat.gs, all = s.stat.g
    playAflDay(w)
    if (rest) expect(s.stat.g).toBe(all)
    games++; started += s.stat.gs - g
  }
  expect(started).toBe(games - Math.floor(games / WINTER.restEvery))
  const after = skill()
  expect(after.SS).toBe(before.SS)
  if (pos === 'DH') expect(after).toEqual(before)
  else expect(after['3B']).toBeGreaterThan(before['3B'])
})

test.each([
  ['SP', { role: 'SP', pitches: 60, gap: 5, outs: 45 }],
  ['RP', { role: 'RP', pitches: 30, gap: 2, outs: 18 }],
] as const)('투수 %s: 간격과 리그 이닝 한도를 지키고, 감독이 쉬는 날에 올릴 수 없다', (role, terms) => {
  const { w, s, id } = playing(pitcherInput, { ...terms })
  const teamId = fallTeamId('dom', s.mine), ids = s.rosters[s.mine]
  const days: number[] = []
  while (!aflOver(w)) {
    w.status[id].injury = null
    const day = w.dayIndex + s.day, outs = s.stat.pitch.outs, can = w.status[id].availableFromDay <= day && outs < terms.outs
    const side = buildSideFrom(w, ids, teamId, day)
    if (!can) {
      expect([side.startingPitcher.id, ...side.bullpen.map(p => p.id)]).not.toContain(id)
      expect(managerOptions(w, side, day, ids).starterIds).not.toContain(id)
    } else if (role === 'SP') expect(side.startingPitcher.id).toBe(id)
    else expect(side.bullpen.map(p => p.id)).toContain(id)
    playAflDay(w)
    if (w.status[id].lastPitchDay === day) { expect(can).toBe(true); days.push(day) }
  }
  expect(days.length).toBeGreaterThan(1)
  for (let i = 1; i < days.length; i++) expect(days[i] - days[i - 1]).toBeGreaterThanOrEqual(terms.gap)
})

test('투구 수 상한: 조건보다 몇 개 넘게 던지지 않는다(타석 도중에는 바꾸지 않는다)', () => {
  const { w, id } = playing(pitcherInput, { role: 'SP', pitches: 40, gap: 5, outs: 300 })
  let games = 0
  while (!aflOver(w)) {
    w.status[id].injury = null
    const game = playAflDay(w).myGame
    if (!game?.pitch) continue
    games++
    expect(game.pitch.pitches).toBeLessThan(40 + 12)
  }
  expect(games).toBeGreaterThan(2)
})

test('대회 중에는 대회 팀 감독·코치만 보이고 요청을 받지 않는다. 대사는 상황에 따라 정해 둔 문장이고 저장을 바꾸지 않는다', () => {
  const { w, s } = playing(pitcherInput, { role: 'RP', pitches: 30, gap: 2, outs: 60 })
  const npcs = Object.keys(w.npcs)
  const staff = eventStaff(w)
  expect(staff.map(x => x.key)).toEqual(['manager', 'coach'])
  expect(staff[0].name).not.toBe(npcOf(structuredClone(w), 'manager').name)
  expect(staff[0].line).toContain('30구')
  expect(Object.keys(w.npcs)).toEqual(npcs)
  for (const role of ['manager', 'coach'] as const) expect(asksFor(w, role)).toEqual([])
  s.day = 5
  s.stat.pitch.outs = 52
  expect(eventStaff(w)[0].line).toContain('얼마 남지 않았습니다')
  s.stat.pitch.outs = 60
  expect(eventStaff(w)[0].line).toContain('채웠습니다')
  expect(eventStaff(w)[1].line).toBeNull()
  delete w.afl
  expect(asksFor(w, 'manager').length).toBeGreaterThan(0)
})

test('대표팀 감독의 말: WBC 투구 수는 첫 등판 전까지, 지면 끝이라는 말은 토너먼트에서만', () => {
  for (const kind of ['wbc', 'premier12'] as const) {
    const w = ready(1, pitcherInput), s = createTournament(w, kind)
    s.stage = 'play'
    const line = () => eventStaff(w)[0].line
    expect(line()).toContain('대표팀')
    expect(!!line()?.includes(`${INTL.wbcPitchMax.pool}구`)).toBe(kind === 'wbc')
    s.day = 1
    expect(!!line()?.includes(`${INTL.wbcPitchMax.pool}구`)).toBe(kind === 'wbc')
    s.stat.g = 1
    expect(line()).toBeNull()
    // 일정이 남아 있는 것처럼 만들어 단계별 말을 본다
    const pool = poolDays(s), game = s.games[0]
    while (s.games.length <= pool * 3) s.games.push(game)
    s.day = pool
    for (const g of s.games[pool]) g.home = w.players[w.me.playerId].nationality
    expect(line()).toContain(kind === 'wbc' ? '지면 끝' : '통과했습니다')
    s.day = pool * 3
    for (const g of s.games[pool * 3]) g.home = w.players[w.me.playerId].nationality
    expect(line()).toContain('지면 끝')
  }
})

test('AFL 감독의 말: 첫날 인사 뒤, 토너먼트에서는 지면 끝', () => {
  const w = ready(1, pitcherInput)
  w.me.level = 'AA'
  const s = createAfl(w)
  s.mine = 0
  s.stage = 'play'
  expect(eventStaff(w)[0].line).toContain('가을 리그')
  while (s.day < AFL.games) playAflDay(w)
  expect(eventStaff(w)[0].line).toContain('지면 끝')
})

test('감독의 중요한 알림은 대회마다 한 번씩만 일정에 오른다', () => {
  const { w, s } = playing(pitcherInput, { role: 'RP', pitches: 30, gap: 2, outs: 60 })
  expect(eventNotice(w)?.text).toContain('30구')
  expect(eventNotice(w)).toBeNull()
  s.day = 5
  expect(eventNotice(w)).toBeNull()
  s.stat.pitch.outs = 55
  expect(eventNotice(w)?.text).toContain('얼마 남지 않았습니다')
  expect(eventNotice(w)).toBeNull()
  s.stat.pitch.outs = 60
  expect(eventNotice(w)?.title).toMatch(/^감독 /)
})

test('참가하면 구단 탭에 참가 선수 기사가 오르고, 진행 중 성적이 개인 기록에 보인 뒤 끝나면 한 줄로 남는다', () => {
  const w = ready(), s = createWinter(w, 'dom')
  expect(w.news?.some(n => n.title?.startsWith('Winter League'))).toBeFalsy()
  respondAfl(w, true)
  const post = w.news!.find(n => n.title?.startsWith('Winter League'))!
  expect(post.kind).toBe('club')
  expect(post.text).toContain(w.players[w.me.playerId].name)
  for (let i = 0; i < 5; i++) playAflDay(w)
  expect(s.stat.g).toBeGreaterThan(0)
  expect(recordTables(w).winter.map(r => r[3])).toEqual(['진행 중'])
  concludeAfl(w)
  const after = recordTables(w).winter
  expect(after).toHaveLength(1)
  expect(after[0][3]).not.toBe('진행 중')
})
