import { expect, test } from 'vitest'
import { computeAwards, playAllStarGame, selectAllStars } from '../../../src/career/awards'
import { settleSeason } from '../../../src/career/roster'
import { clubKey, emptyStat, statOf, type World } from '../../../src/career/world'
import { TEAMS } from '../../../src/data/teams'
import { fromJson } from '../../../src/save'
import { simulateGame } from '../../../src/sim/game'
import { createRng } from '../../../src/sim/rng'
import { indoor, makeSide } from '../../support/sim'
import { newWorld } from '../../support/career'

const mlb = (w: World, lg: 'AL' | 'NL') => TEAMS.filter(t => t.league === lg).flatMap(t => w.clubs[clubKey(t.id, 'MLB')])
const hitters = (w: World) => mlb(w, 'AL').filter(id => w.players[id].position !== 'P')
const pitchers = (w: World) => mlb(w, 'AL').filter(id => w.players[id].position === 'P')
const al = (w: World) => computeAwards(w).find(a => a.league === 'AL')!
const good = (w: World, id: string) => { const s = statOf(w, id); s.g = 150; s.bat = { ...emptyStat().bat, pa: 650, ab: 580, h: 180, d: 30, hr: 30, bb: 60 } }

test('신인 자격: 지난 시즌까지 타수 130·이닝 50을 넘으면 신인왕 후보가 아니다', () => {
  const w = newWorld(1), [vet, kid] = hitters(w)
  for (const id of mlb(w, 'AL')) { w.status[id].mlbSeasons = 4; w.status[id].mlbDays = 500 }
  for (const id of [vet, kid]) { good(w, id); w.status[id].mlbDays = 30; w.status[id].mlbSeasons = 1 }
  statOf(w, vet).bat.h = 220
  w.status[vet].mlbAb = 131; w.status[kid].mlbAb = 130 // 잠깐 뛴 적이 있어도 130타수까지는 신인
  expect(al(w).roy).toBe(kid)
  w.status[kid].mlbOuts = 151; w.status[vet].mlbAb = 0
  expect(al(w).roy).toBe(vet)
})

test('시즌 타수·아웃은 시즌이 넘어갈 때 통산에 더한다', () => {
  const w = newWorld(1), st = w.status[hitters(w)[0]]
  st.mlbAb = 100; st.seasonMlbAb = 50; st.seasonMlbOuts = 9
  settleSeason(w)
  expect([st.mlbAb, st.mlbOuts, st.seasonMlbAb, st.seasonMlbOuts]).toEqual([150, 9, undefined, undefined])
})

test('투수 골드글러브', () => {
  const w = newWorld(1), [p1, p2] = pitchers(w)
  for (const id of [p1, p2]) statOf(w, id).pitch = { ...emptyStat().pitch, outs: 500, r: 70 }
  w.players[p1].bat.fielding = 40; w.players[p2].bat.fielding = 90
  expect(al(w).goldGlove.P).toBe(p2)
})

test('재기상: 지난 시즌보다 크게 오른 베테랑. 지난 시즌 점수가 없으면 시상하지 않는다', () => {
  const w = newWorld(1), [a, b] = hitters(w)
  for (const id of [a, b]) { good(w, id); w.status[id].mlbSeasons = 3 }
  expect(al(w).comeback).toBeUndefined()
  w.prev = { [a]: -2.5, [b]: 2 }
  expect(al(w).comeback).toBe(a)
  w.status[a].mlbSeasons = 0
  expect(al(w).comeback).not.toBe(a)
})

test('MVP는 성적이 같으면 수비·주루·팀 성적이 앞선 선수', () => {
  for (const edge of ['field', 'run', 'team'] as const) {
    const w = newWorld(1)
    const [a] = hitters(w), b = hitters(w).find(id => !w.clubs[clubKey(TEAMS.find(t => w.clubs[clubKey(t.id, 'MLB')].includes(a))!.id, 'MLB')].includes(id))!
    for (const id of [a, b]) { good(w, id); w.players[id].bat.fielding = 50 }
    if (edge === 'field') w.players[b].bat.fielding = 90
    if (edge === 'run') statOf(w, b).bat.sb = 40
    if (edge === 'team') { const t = TEAMS.find(t => w.clubs[clubKey(t.id, 'MLB')].includes(b))!; w.standings[clubKey(t.id, 'MLB')] = { w: 110, l: 52, rs: 0, ra: 0 } }
    expect(al(w).mvp, edge).toBe(b)
  }
})

test('올스타전 홈은 해마다 바뀐다', () => {
  for (const [year, home] of [[2027, 'NL'], [2028, 'AL']] as const) {
    const w = newWorld(1); w.year = year
    const s = selectAllStars(w), me = w.me.playerId
    w.allStars = { AL: [...s.AL, me], NL: s.NL }
    const r = playAllStarGame(w)
    expect(r.mine!.home).toBe(home)
    expect(r.mine!.allStar).toBe(home === 'AL' ? 'home' : 'away')
    expect(r.alRuns).toBe(home === 'AL' ? r.mine!.homeRuns : r.mine!.awayRuns)
    const { away, home: h } = r.mine!.staffs!
    expect(away.length).toBeGreaterThan(0)
    expect(h.reduce((n, p) => n + p.line.r, 0)).toBe(r.mine!.awayRuns)   // 홈 투수가 내준 점수 = 원정 득점
  }
})

test('블론 세이브: 세이브 상황에서 동점을 내준 구원 투수에게 적는다', () => {
  let bs = 0
  for (let i = 0; i < 300; i++) {
    const home = makeSide(createRng(100 + i), 'H', { bench: 4, bullpen: 8 }), away = makeSide(createRng(200 + i), 'A', { bench: 4, bullpen: 8 })
    const r = simulateGame({ home, away, weather: indoor, postseason: false }, createRng(i))
    for (const [id, l] of Object.entries(r.pitching)) {
      if (!l.bs) continue
      bs++
      expect([home.startingPitcher.id, away.startingPitcher.id]).not.toContain(id)
      expect(l.sv).toBe(0)
      expect(l.r + (l.irs ?? 0)).toBeGreaterThanOrEqual(0)
    }
  }
  expect(bs).toBeGreaterThan(20)
})

test('예전 저장에서 보류 중인 지명권 트레이드는 지운다', () => {
  const w = newWorld(1)
  w.me.pendingTrade = { to: 'BOS', swapped: 'x', sweet: { kind: 'pick' } as never }
  const r = fromJson(JSON.stringify(w))
  expect(r.ok && r.world.me.pendingTrade).toBeNull()
})
