import { expect, test } from 'vitest'
import { hitterInput, newWorld } from './fixtures'
import { TEAMS } from '../../src/data/teams'
import { clubKey, createWorld, SAVE_VERSION } from '../../src/career/world'
import { fromJson, toJson } from '../../src/save'
import { swapPlayers, addToForty, isActiveMlb, optionsLeft, removeFromForty, rosterProblems, serviceYears } from '../../src/career/roster'
import { overall } from '../../src/career/overall'
import { clubOf } from '../../src/career/world'
import { ACTIVE_SIZE, IL_MIN_DAYS, OPTION_YEARS, ROSTER_FORTY, SERVICE_DAYS_PER_YEAR } from '../../src/career/rules'

test('새 월드: 모든 구단의 forty는 40명이고 중복이 없으며 MLB 26명이 전부 들어 있다', () => {
  const w = newWorld(1)
  for (const t of TEAMS) {
    const f = w.forty[t.id]
    expect(f).toHaveLength(40)
    expect(new Set(f).size).toBe(40)
    for (const id of w.clubs[clubKey(t.id, 'MLB')]) expect(f).toContain(id)
  }
})

test('새 월드: forty의 나머지 14명은 AAA·AA 선수이고 투수·야수가 각각 최소 4명', () => {
  const w = newWorld(1)
  for (const t of TEAMS) {
    const mlb = new Set(w.clubs[clubKey(t.id, 'MLB')])
    const rest = w.forty[t.id].filter(id => !mlb.has(id))
    expect(rest).toHaveLength(14)
    const minors = new Set([...w.clubs[clubKey(t.id, 'AAA')], ...w.clubs[clubKey(t.id, 'AA')]])
    for (const id of rest) expect(minors.has(id)).toBe(true)
    const pit = rest.filter(id => w.players[id].position === 'P').length
    expect(pit).toBeGreaterThanOrEqual(4)
    expect(rest.length - pit).toBeGreaterThanOrEqual(4)
  }
})

test('새 월드: 시즌·마이너 누적은 0이고 il은 null, 내 선수는 서비스·옵션도 0', () => {
  const w = newWorld(1)
  expect([w.status[w.me.playerId].mlbDays, w.status[w.me.playerId].optionsUsed]).toEqual([0, 0])
  for (const s of Object.values(w.status)) {
    expect([s.seasonMlbDays, s.minorDays]).toEqual([0, 0])
    expect(s.il).toBeNull(); expect(s.noDemotion).toBe(false)
  }
})

test('SAVE_VERSION은 6이고 저장→불러오기에서 forty가 보존된다', () => {
  expect(SAVE_VERSION).toBe(6)
  const w = newWorld(1)
  const r = fromJson(toJson(w))
  expect(r.ok && r.world.forty).toEqual(w.forty)
  const { forty: _f, ...rest } = w; void _f
  expect(fromJson(JSON.stringify(rest))).toEqual({ ok: false, reason: 'invalid' })
})

test('rules 상수 값', () => {
  expect([ROSTER_FORTY, ACTIVE_SIZE, SERVICE_DAYS_PER_YEAR, OPTION_YEARS]).toEqual([40, 26, 172, 3])
  expect(IL_MIN_DAYS).toEqual({ hitter: 10, pitcher: 15 })
})

test('serviceYears와 optionsLeft', () => {
  const st = (mlbDays: number, optionsUsed = 0) => ({ mlbDays, optionsUsed }) as never
  expect([171, 172, 343, 344].map(d => serviceYears(st(d)))).toEqual([0, 1, 1, 2])
  expect(optionsLeft(st(0, 1))).toBe(OPTION_YEARS - 1)
})

const outsider = (w: ReturnType<typeof newWorld>, teamId: string) => {
  const mlb = new Set(w.clubs[clubKey(teamId, 'MLB')])
  return w.forty[teamId].filter(id => !mlb.has(id))
}

test('addToForty: 이미 있으면 null, removeFromForty는 뺀다', () => {
  const w = newWorld(1), t = TEAMS[0].id, id = w.forty[t][0]
  expect(addToForty(w, t, id)).toBeNull()
  removeFromForty(w, t, id)
  expect(w.forty[t]).not.toContain(id)
  expect(w.forty[t]).toHaveLength(39)
})

test('addToForty: 꽉 찼으면 MLB 소속·내 선수가 아닌 가장 낮은 선수가 빠진다', () => {
  const w = newWorld(1), t = TEAMS[0].id
  const rest = outsider(w, t)
  const min = Math.min(...rest.map(id => overall(w.players[id])))
  const expected = rest.filter(id => overall(w.players[id]) === min).sort()[0]
  const newcomer = w.clubs[clubKey(t, 'A')][0]
  expect(addToForty(w, t, newcomer)).toBe(expected)
  expect(w.forty[t]).toContain(newcomer)
  expect(w.forty[t]).toHaveLength(40)
})

test('addToForty: 내 선수는 value가 가장 낮아도 빠지지 않는다', () => {
  const w = newWorld(1), t = TEAMS[0].id
  const rest = outsider(w, t)
  const mine = rest.reduce((a, b) => (overall(w.players[b]) < overall(w.players[a]) ? a : b)) // 가장 높은 선수
  w.me.playerId = mine
  for (const k of Object.keys(w.players[mine].bat)) (w.players[mine].bat as Record<string, number>)[k] = 1
  if (w.players[mine].pitch) for (const k of Object.keys(w.players[mine].pitch!)) (w.players[mine].pitch as Record<string, number>)[k] = 1
  expect(addToForty(w, t, w.clubs[clubKey(t, 'A')][0])).not.toBe(mine)
  expect(w.forty[t]).toContain(mine)
})

test('addToForty: 후보가 없으면 Error', () => {
  const w = newWorld(1), t = TEAMS[0].id
  w.forty[t] = [...w.clubs[clubKey(t, 'MLB')], ...w.clubs[clubKey(t, 'AAA')].slice(0, 14)]
  w.clubs[clubKey(t, 'MLB')].push(...w.clubs[clubKey(t, 'AAA')].slice(0, 14)) // 40명 전부 MLB 클럽 소속
  expect(() => addToForty(w, t, w.clubs[clubKey(t, 'A')][0])).toThrow()
})

test('isActiveMlb', () => {
  const w = newWorld(1), t = TEAMS[0].id, id = w.clubs[clubKey(t, 'MLB')][0]
  expect(isActiveMlb(w, id)).toBe(true)
  w.status[id].il = { sinceDay: 0, minDays: 10, long: false }
  expect(isActiveMlb(w, id)).toBe(false)
  expect(isActiveMlb(w, w.clubs[clubKey(t, 'AAA')][0])).toBe(false)
})

test('rosterProblems: 새 월드는 비어 있고 어긋난 월드는 각각 문제를 돌려준다', () => {
  expect(rosterProblems(newWorld(1))).toEqual([])
  const t = TEAMS[0].id
  const a = newWorld(1); a.forty[t].push(a.clubs[clubKey(t, 'A')][0])
  expect(rosterProblems(a).some(m => m.includes('40'))).toBe(true)
  const b = newWorld(1); b.forty[t] = b.forty[t].filter(id => id !== b.clubs[clubKey(t, 'MLB')][0])
  expect(rosterProblems(b).some(m => m.includes('MLB'))).toBe(true)
  const c = newWorld(1); c.forty[t][1] = c.forty[t][0]
  expect(rosterProblems(c).some(m => m.includes('중복'))).toBe(true)
  const d = newWorld(1); d.clubs[clubKey(t, 'AA')].push(d.clubs[clubKey(t, 'AAA')][0])
  expect(rosterProblems(d).some(m => m.includes('한 클럽'))).toBe(true)
  const e = newWorld(1); e.status[e.clubs[clubKey(t, 'MLB')][0]].il = { sinceDay: 0, minDays: 60, long: true }
  expect(rosterProblems(e).some(m => m.includes('60일'))).toBe(true)
})

const pick = (w: ReturnType<typeof newWorld>, team: string, lv: string, pit: boolean, skip = 0) =>
  w.clubs[clubKey(team, lv as never)].filter(id => w.players[id].position === 'P' === pit && id !== w.me.playerId)[skip]

test('swapPlayers: AAA 투수 교환', () => {
  const w = newWorld(1), [A, B] = [TEAMS[0].id, TEAMS[1].id]
  const a = pick(w, A, 'AAA', true), b = pick(w, B, 'AAA', true)
  swapPlayers(w, a, b)
  expect([clubOf(w, a), clubOf(w, b)]).toEqual([clubKey(B, 'AAA'), clubKey(A, 'AAA')])
  expect(rosterProblems(w)).toEqual([])
})

test('swapPlayers: MLB 교환은 두 구단 40인을 갱신한다', () => {
  const w = newWorld(1), [A, B] = [TEAMS[0].id, TEAMS[1].id]
  const a = pick(w, A, 'MLB', true), b = pick(w, B, 'MLB', true)
  swapPlayers(w, a, b)
  expect(w.forty[A]).toContain(b); expect(w.forty[A]).not.toContain(a)
  expect(w.forty[B]).toContain(a); expect(w.forty[B]).not.toContain(b)
  expect(rosterProblems(w)).toEqual([])
})

test('swapPlayers: 40인이 꽉 차도 40명을 넘지 않는다', () => {
  const w = newWorld(1), [A, B] = [TEAMS[0].id, TEAMS[1].id]
  const inF = (t: string) => w.clubs[clubKey(t, 'AAA')].find(id => w.forty[t].includes(id) && w.players[id].position === 'P' && id !== w.me.playerId)!
  const out = (t: string) => w.clubs[clubKey(t, 'AAA')].find(id => !w.forty[t].includes(id) && w.players[id].position === 'P' && id !== w.me.playerId)!
  swapPlayers(w, inF(A), out(B))
  expect(w.forty[A]).toHaveLength(40); expect(w.forty[B].length).toBeLessThanOrEqual(40)
  expect(rosterProblems(w)).toEqual([])
})

test('swapPlayers: 조건을 어기면 던진다', () => {
  const w = newWorld(1), [A, B] = [TEAMS[0].id, TEAMS[1].id]
  const p = pick(w, A, 'AAA', true), h = pick(w, B, 'AAA', false)
  expect(() => swapPlayers(w, p, h)).toThrow('교환할 수 없는 선수입니다')
  const h1 = pick(w, A, 'AAA', false)
  const h2 = w.clubs[clubKey(B, 'AAA')].find(id => w.players[id].position !== 'P' && w.players[id].position !== w.players[h1].position && id !== w.me.playerId)!
  expect(() => swapPlayers(w, h1, h2)).toThrow('교환할 수 없는 선수입니다')
  expect(() => swapPlayers(w, p, pick(w, B, 'AA', true))).toThrow('교환할 수 없는 선수입니다')
  const q = pick(w, B, 'AAA', true); w.status[q].il = { sinceDay: 0, minDays: 10, long: false }
  expect(() => swapPlayers(w, p, q)).toThrow('교환할 수 없는 선수입니다')
})

test('swapPlayers: 내 선수가 끼면 me.teamId가 바뀐다', () => {
  const w = newWorld(1), me = w.me.playerId, [mt, lv] = clubOf(w, me).split(':')
  const B = TEAMS.find(t => t.id !== mt)!.id
  const mp = w.players[me].position
  const o = w.clubs[clubKey(B, lv as never)].find(id => w.players[id].position === mp)!
  swapPlayers(w, me, o)
  expect(w.me.teamId).toBe(B); expect(w.me.level).toBe(lv)
  expect(rosterProblems(w)).toEqual(w.me.level === 'MLB' ? rosterProblems(w) : [])
})

test('생성 시 서비스·옵션: 나이에 비례하고 상한 안이며 내 선수는 0, 같은 시드는 같은 값', () => {
  const w = newWorld(1)
  const mlb = TEAMS.flatMap(t => w.clubs[clubKey(t.id, 'MLB')]).filter(id => id !== w.me.playerId)
  const avg = (ids: string[], f: (id: string) => number) => ids.reduce((n, id) => n + f(id), 0) / ids.length
  const old = mlb.filter(id => w.players[id].age >= 31), young = mlb.filter(id => w.players[id].age <= 25)
  expect(old.length).toBeGreaterThan(0); expect(young.length).toBeGreaterThan(0)
  expect(avg(old, id => w.status[id].mlbDays)).toBeGreaterThan(avg(young, id => w.status[id].mlbDays) + 3 * SERVICE_DAYS_PER_YEAR)
  expect(old.some(id => w.status[id].optionsUsed === OPTION_YEARS)).toBe(true)
  for (const id of Object.keys(w.status)) {
    expect(w.status[id].mlbDays).toBeLessThanOrEqual(15 * SERVICE_DAYS_PER_YEAR)
    expect(w.status[id].optionsUsed).toBeLessThanOrEqual(OPTION_YEARS)
  }
  const again = createWorld({ seed: 1, me: hitterInput })
  expect(again.status).toEqual(w.status)
  expect(again.players).toEqual(w.players)
})

test('rosterProblems: 자유계약 풀 검사', () => {
  const w = newWorld(1)
  const club = w.clubs[clubKey(TEAMS[0].id, 'A')]
  const id = club.find(x => x !== w.me.playerId)!
  club.splice(club.indexOf(id), 1); w.freeAgents.push(id)
  expect(rosterProblems(w)).toEqual([])
  w.freeAgents.push(id)
  expect(rosterProblems(w).some(p => p.includes('풀에 중복'))).toBe(true)
  w.freeAgents.pop(); club.push(id)
  expect(rosterProblems(w).some(p => p.includes('클럽과 풀 양쪽'))).toBe(true)
  w.freeAgents.pop(); club.pop()
  expect(rosterProblems(w).some(p => p.includes('어디에도 없음'))).toBe(true)
})
