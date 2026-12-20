import { announceAwards, batValue, computeAwards, pitchValue, playAllStarGame, selectAllStars } from '../../src/career/awards'
import { isUtility } from '../../src/career/generate'
import { clubKey, emptyStat, statOf, type World } from '../../src/career/world'
import { TEAMS } from '../../src/data/teams'
import { newWorld } from './fixtures'
import type { BattingLine, PitchingLine } from '../../src/sim/game'

const mlb = (w: World, league: 'AL' | 'NL') => TEAMS.filter(t => t.league === league).flatMap(t => w.clubs[clubKey(t.id, 'MLB')])
const leagueOf = (w: World, id: string) => TEAMS.find(t => w.clubs[clubKey(t.id, 'MLB')].includes(id))!.league
const bat = (over: Partial<BattingLine>): BattingLine => ({ ...emptyStat().bat, ...over })
const pit = (over: Partial<PitchingLine>): PitchingLine => ({ ...emptyStat().pitch, ...over })
const hitters = (w: World, league: 'AL' | 'NL') => mlb(w, league).filter(id => w.players[id].position !== 'P')
const pitchers = (w: World, league: 'AL' | 'NL') => mlb(w, league).filter(id => w.players[id].position === 'P')
const star = (w: World, id: string, k = 1) => { const s = statOf(w, id); s.g = 150; s.bat = bat({ pa: 650, ab: 580, h: 200 * k, d: 40, hr: 45, bb: 70, hbp: 0, sf: 0 }) }
const ace = (w: World, id: string, k = 1) => { const s = statOf(w, id); s.g = 32; s.gs = 32; s.pitch = pit({ outs: 600, r: Math.round(50 / k), k: 250 }) }

test('batValue/pitchValue: PA·IP 0이면 0, 좋을수록 큼', () => {
  expect(batValue(emptyStat().bat)).toBe(0); expect(pitchValue(emptyStat().pitch)).toBe(0)
  expect(batValue(bat({ pa: 600, ab: 550, h: 180, hr: 40, bb: 50 }))).toBeGreaterThan(batValue(bat({ pa: 600, ab: 550, h: 130, hr: 10, bb: 40 })))
  expect(batValue(bat({ pa: 600, ab: 550, h: 120, bb: 30 }))).toBeLessThan(0) // 평균 이하는 음수
  expect(pitchValue(pit({ outs: 600, r: 50 }))).toBeGreaterThan(0); expect(pitchValue(pit({ outs: 600, r: 120 }))).toBeLessThan(0)
  expect(pitchValue(pit({ outs: 600, r: 60 }))).toBeCloseTo((4.6 - 60 * 27 / 600) * 200 / 9, 6)
})
test('MVP·사이영·신인왕·구원: 같은 리그의 최고 점수 선수', () => {
  const w = newWorld(1)
  const [h1, h2] = hitters(w, 'AL'), [p1, p2] = pitchers(w, 'AL'), [r1, r2] = pitchers(w, 'AL').slice(2)
  star(w, h1, 1.2); star(w, h2, 1)
  ace(w, p1, 1.3); ace(w, p2, 1)
  const rs = statOf(w, r1); rs.g = 60; rs.pitch = pit({ outs: 70, r: 8, k: 90 })
  const rs2 = statOf(w, r2); rs2.g = 60; rs2.pitch = pit({ outs: 70, r: 14, k: 60 })
  w.status[h2].mlbSeasons = 3; w.status[p1].mlbSeasons = 5; w.status[h1].mlbSeasons = 5
  const al = computeAwards(w).find(a => a.league === 'AL')!
  expect(al.mvp).toBe(p1)   // 투수 가치도 ×0.8로 겨룬다: 에이스가 타자보다 높다
  expect(al.cyYoung).toBe(p1); expect(al.reliever).toBe(r1)
  expect(w.lastAwards).toHaveLength(2)
})
test('신인왕은 신인 자격이 있는 선수만', () => {
  const w = newWorld(1)
  const hs = hitters(w, 'NL')
  for (const id of mlb(w, 'NL')) w.status[id].mlbDays = 500
  star(w, hs[0], 1.5); star(w, hs[1], 1.1); w.status[hs[1]].mlbDays = 0
  expect(computeAwards(w).find(a => a.league === 'NL')!.roy).toBe(hs[1])
})
test('리그가 섞이지 않는다(AL 상은 AL 선수만)', () => {
  const w = newWorld(1)
  star(w, hitters(w, 'NL')[0], 2); ace(w, pitchers(w, 'NL')[0], 2)
  star(w, hitters(w, 'AL')[0]); ace(w, pitchers(w, 'AL')[0])
  for (const a of computeAwards(w)) {
    const ids = [a.mvp, a.cyYoung, a.roy, a.reliever, ...Object.values(a.goldGlove), ...Object.values(a.silverSlugger)]
    for (const id of ids) expect(leagueOf(w, id)).toBe(a.league)
  }
})
test('골드글러브는 포지션별 1명, 유틸리티는 isUtility 선수만', () => {
  const w = newWorld(1)
  for (const id of [...mlb(w, 'AL'), ...mlb(w, 'NL')]) if (w.players[id].position !== 'P') { statOf(w, id).g = 100; statOf(w, id).field = 200 }
  const ut = hitters(w, 'AL')[0]
  w.players[ut].posSkill = { C: 30, '1B': 30, '2B': 90, '3B': 30, SS: 90, LF: 90, CF: 30, RF: 30 }
  statOf(w, ut).g = 150
  expect(isUtility(w.players[ut])).toBe(true)
  const al = computeAwards(w).find(a => a.league === 'AL')!
  for (const [pos, id] of Object.entries(al.goldGlove)) {
    if (pos === 'UT') expect(isUtility(w.players[id])).toBe(true)
    else expect(w.players[id].position).toBe(pos)
  }
  expect(Object.keys(al.goldGlove).filter(k => k !== 'UT').sort()).toEqual(['1B', '2B', '3B', 'C', 'CF', 'LF', 'RF', 'SS']) // 투수(P)는 이닝을 채워야 해서 여기선 없다
  expect(al.goldGlove.UT).toBeDefined()
  // 경기 수가 60 미만이면 후보가 아니다 → 칸이 비면 키를 만들지 않는다
  const w2 = newWorld(1)
  expect(Object.keys(computeAwards(w2).find(a => a.league === 'AL')!.goldGlove)).toEqual([])
})
test('올스타: 리그별 선수 중복 없음, 투수·포수 포함, 모두 그 리그 소속', () => {
  const w = newWorld(1)
  for (const id of hitters(w, 'AL').slice(0, 20)) star(w, id, 1.1)
  for (const id of pitchers(w, 'AL').slice(0, 20)) ace(w, id)
  const s = selectAllStars(w)
  for (const lg of ['AL', 'NL'] as const) {
    expect(new Set(s[lg]).size).toBe(s[lg].length)
    expect(s[lg].length).toBeGreaterThanOrEqual(15); expect(s[lg].length).toBeLessThanOrEqual(20)
    expect(s[lg].some(id => w.players[id].position === 'P')).toBe(true); expect(s[lg].some(id => w.players[id].position === 'C')).toBe(true)
    for (const id of s[lg]) expect(leagueOf(w, id)).toBe(lg)
  }
})
test('올스타전은 점수를 돌려주고 stats·standings를 바꾸지 않는다', () => {
  const w = newWorld(1)
  const before = JSON.stringify([w.stats, w.standings])
  const r = playAllStarGame(w)
  expect(r.alRuns).not.toBe(r.nlRuns)
  expect(JSON.stringify([w.stats, w.standings])).toBe(before)
  expect(w.allStars).not.toBeNull(); expect(w.news.at(-1)!.text).toContain('올스타전')
})
test('내 선수가 수상하면 me.awards에 기록, 올스타면 소식', () => {
  const w = newWorld(1)
  w.me.teamId = TEAMS.find(t => t.league === 'AL')!.id; w.me.level = 'MLB'
  const me = w.players[w.me.playerId]
  w.clubs[clubKey(w.me.teamId, 'MLB')][0] = me.id // 내 선수를 AL MLB 클럽으로 옮겨 시상 대상으로
  w.clubs[clubKey(w.me.teamId, 'A')] = w.clubs[clubKey(w.me.teamId, 'A')].filter(id => id !== me.id)
  star(w, me.id, 3); w.status[me.id].mlbSeasons = 0; w.me.popularity = 99
  const s = selectAllStars(w); expect(s.AL).toContain(me.id)
  computeAwards(w)
  expect(w.me.awards.some(a => a.includes('MVP') && a.includes('AL') && a.includes(String(w.year)))).toBe(true)
  expect(w.news.some(n => n.text.includes('MVP'))).toBe(false) // 소식은 시상식 날짜(비시즌 2주 목요일)에 나온다
  w.phase = 'offseason'; w.offseasonWeek = 1
  announceAwards(w, 1)
  expect(w.news.some(n => n.kind === 'mine' && n.text.includes('MVP'))).toBe(true)
})
test('올스타: IL 선수는 뽑지 않아 올스타전이 예외 없이 열린다', () => {
  const w = newWorld(1)
  for (const id of hitters(w, 'AL').slice(0, 30)) { star(w, id, 1.5); w.status[id].il = { sinceDay: 0, minDays: 15, long: false } }
  const s = selectAllStars(w)
  expect(s.AL.some(id => w.status[id].il)).toBe(false)
  expect(() => playAllStarGame(w)).not.toThrow()
})
test('올스타: 내 선수는 메이저에서 충분히 뛰어야 뽑힌다', () => {
  const w = newWorld(1)
  w.me.teamId = TEAMS.find(t => t.league === 'AL')!.id; w.me.level = 'MLB'
  const id = w.me.playerId
  w.clubs[clubKey(w.me.teamId, 'MLB')][0] = id
  w.clubs[clubKey(w.me.teamId, 'A')] = w.clubs[clubKey(w.me.teamId, 'A')].filter(x => x !== id)
  w.me.popularity = 100
  star(w, id, 3)
  w.me.splits = [{ year: w.year, teamId: w.me.teamId, level: 'AAA', stat: statOf(w, id) }]
  const picked = () => [...selectAllStars(w).AL, ...selectAllStars(w).NL].includes(id)
  expect(picked()).toBe(false) // 트리플A 성적뿐
  w.me.splits[0]!.level = 'MLB'
  expect(picked()).toBe(true)
  w.stats[id] = { ...emptyStat(), g: 3, bat: bat({ pa: 12, ab: 10, h: 8, hr: 3 }) }
  w.me.splits[0]!.stat = w.stats[id]
  expect(picked()).toBe(false) // 3경기
})
