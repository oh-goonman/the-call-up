import { expect, test } from 'vitest'
import { newWorld } from './fixtures'
import { TEAMS } from '../../src/data/teams'
import { clubKey, SAVE_VERSION } from '../../src/career/world'
import { fromJson, toJson } from '../../src/save'
import { addToForty, isActiveMlb, optionsLeft, removeFromForty, rosterProblems, serviceYears } from '../../src/career/roster'
import { overall } from '../../src/career/overall'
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

test('새 월드: 모든 선수의 서비스·옵션 필드는 0이고 il은 null', () => {
  const w = newWorld(1)
  for (const s of Object.values(w.status)) {
    expect([s.mlbDays, s.seasonMlbDays, s.minorDays, s.optionsUsed]).toEqual([0, 0, 0, 0])
    expect(s.il).toBeNull(); expect(s.noDemotion).toBe(false)
  }
})

test('SAVE_VERSION은 3이고 저장→불러오기에서 forty가 보존된다', () => {
  expect(SAVE_VERSION).toBe(3)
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
