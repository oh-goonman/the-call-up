import { expect, test } from 'vitest'
import { newWorld } from './fixtures'
import { TEAMS } from '../../src/data/teams'
import { clubKey, SAVE_VERSION } from '../../src/career/world'
import { fromJson, toJson } from '../../src/save'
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
