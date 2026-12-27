import { overall } from '../../../src/career/overall'
import { removeFromForty, rosterProblems } from '../../../src/career/roster'
import { protectProspects, rule5Eligible, runRule5 } from '../../../src/career/rule5'
import { RULE5_MARGIN, ROSTER_FORTY } from '../../../src/career/rules'
import { clubKey, clubOf, type World } from '../../../src/career/world'
import { LEVELS, TEAMS } from '../../../src/data/teams'
import { newWorld, clubSize } from '../../support/career'
import { FRONT_PROSPECT } from '../../../src/career/front-prospect'
for (const p of Object.values(FRONT_PROSPECT)) Object.assign(p, { prospect: 1, protect: 0, lean: 0 })

const ov = (w: World, id: string) => overall(w.players[id])
const teamOf = (w: World, id: string) => clubOf(w, id).split(':')[0]
const kinds = (w: World) => Object.fromEntries(Object.entries(w.clubs).map(([k, ids]) =>
  [k, [ids.length, ids.filter(id => w.players[id].position === 'P').length]]))
const noneEligible = (w: World) => { for (const s of Object.values(w.status)) s.proSeasons = 0 }
/** 팀 `from`의 ROK 선수를 `like`와 같은 실력의 룰5 자격자로 만든다. */
const makeStar = (w: World, id: string, like: string) => {
  Object.assign(w.players[id], structuredClone(w.players[like]), { id, age: 24 })
  w.status[id].proSeasons = 9
  for (const t of TEAMS) removeFromForty(w, t.id, id)
}

test('보호: 좋은 자격자는 40인에 들어가고 40인 크기는 40 이하', () => {
  const w = newWorld(1)
  noneEligible(w)
  const id = w.clubs[clubKey('LAD', 'ROK')].find(x => x !== w.me.playerId)!
  makeStar(w, id, w.clubs[clubKey('LAD', 'MLB')].reduce((a, b) => (ov(w, b) > ov(w, a) ? b : a)))
  protectProspects(w)
  expect(w.forty.LAD).toContain(id)
  for (const t of TEAMS) expect(w.forty[t.id].length).toBeLessThanOrEqual(ROSTER_FORTY)
  expect(rosterProblems(w)).toEqual([])
})

test('지명: 자격자가 지명 팀 MLB로 가고 팀당 1명, 자기 팀 선수는 지명하지 않는다', () => {
  const w = newWorld(1)
  const before = kinds(w), teams = Object.fromEntries(Object.keys(w.players).map(id => [id, teamOf(w, id)]))
  const picks = runRule5(w)
  expect(picks.length).toBeGreaterThan(0)
  expect(new Set(picks.map(p => p.to)).size).toBe(picks.length)
  expect(picks.map(p => p.to)).toEqual(w.draftOrder.filter(t => picks.some(p => p.to === t)))
  for (const { id, from, to } of picks) {
    expect(from).not.toBe(to)
    expect(from).toBe(teams[id])
    expect(w.clubs[clubKey(to, 'MLB')]).toContain(id)
    expect(w.forty[to]).toContain(id)
    expect(w.status[id].rule5).toEqual({ from })
    expect(rule5Eligible(w, id)).toBe(false)
  }
  expect(rosterProblems(w)).toEqual([])
  expect(kinds(w)).toEqual(before)
})

test('지명: 모든 MLB 선수보다 한참 낮으면 뽑지 않는다', () => {
  const w = newWorld(1)
  noneEligible(w)
  const id = w.clubs[clubKey('LAD', 'ROK')].find(x => x !== w.me.playerId && w.players[x].position !== 'P')!
  w.status[id].proSeasons = 9
  const pos = w.players[id].position
  const weakest = Math.min(...TEAMS.flatMap(t => w.clubs[clubKey(t.id, 'MLB')]).filter(x => w.players[x].position === pos).map(x => ov(w, x)))
  expect(rule5Eligible(w, id)).toBe(true)
  expect(ov(w, id)).toBeLessThan(weakest)
  expect(runRule5(w)).toEqual([])
})

test('지명: 내려보낼 선수보다 조금(RULE5_MARGIN 안)만 낮아도 뽑지 않고, 같으면 뽑는다', () => {
  const w = newWorld(1)
  noneEligible(w)
  const id = w.clubs[clubKey('LAD', 'ROK')].find(x => x !== w.me.playerId && w.players[x].position !== 'P')!
  w.status[id].proSeasons = 9
  const pos = w.players[id].position
  const setAll = (x: string, v: number) => { const o = w.players[x].bat as unknown as Record<string, number>; for (const k of Object.keys(o)) o[k] = v }
  for (const t of TEAMS) for (const x of w.clubs[clubKey(t.id, 'MLB')]) if (w.players[x].position === pos) setAll(x, 50)
  setAll(id, 50 - RULE5_MARGIN + 1)
  expect(runRule5(structuredClone(w))).toEqual([])
  setAll(id, 50)
  expect(runRule5(w).map(p => p.id)).toEqual([id])
})

test('내 선수가 지명되면 teamId·level·teamSince가 맞는다', () => {
  const w = newWorld(1), me = w.me.playerId, from = w.me.teamId
  noneEligible(w)
  const like = TEAMS.flatMap(t => w.clubs[clubKey(t.id, 'MLB')]).filter(x => w.players[x].position === w.players[me].position)
    .sort((a, b) => ov(w, b) - ov(w, a))[0]
  makeStar(w, me, like)
  w.me.pendingTrade = { teamId: 'NYY' } as never
  w.me.talks = [{ kind: 'extension', teamId: from, round: 1, state: 'open', terms: { years: 1, salaryK: 1000 }, history: [], deadlineWeek: null }]
  const picks = runRule5(w)
  expect(picks).toHaveLength(1)
  const { to } = picks[0]
  expect(w.me).toMatchObject({ teamId: to, level: 'MLB', teamSince: w.year + 1, pendingTrade: null, pendingConsent: null, pendingOffer: null })
  expect(w.clubs[clubKey(to, 'MLB')]).toContain(me)
  expect(w.me.talks.every(t => t.teamId === to)).toBe(true)
  expect(rosterProblems(w)).toEqual([])
})

test('바꿀 m이나 q가 없으면 지명하지 않고 예외 없음', () => {
  const noM = newWorld(1)
  for (const s of Object.values(noM.status)) s.optionsUsed = 3
  expect(runRule5(noM)).toEqual([])
  const noQ = newWorld(1)
  noQ.waivers = TEAMS.flatMap(t => noQ.clubs[clubKey(t.id, 'AAA')].map(id => ({ id, teamId: t.id, sinceDay: 0 })))
  expect(runRule5(noQ)).toEqual([])
})

test('같은 world 복제 두 번 → 같은 결과, rngState 불변', () => {
  const a = newWorld(1), b = structuredClone(a), rng = a.rngState
  protectProspects(a); protectProspects(b)
  expect(runRule5(a)).toEqual(runRule5(b))
  expect(a).toEqual(b)
  expect(a.rngState).toBe(rng)
  for (const t of TEAMS) for (const lv of LEVELS) expect(a.clubs[clubKey(t.id, lv)]).toHaveLength(clubSize(lv))
})
