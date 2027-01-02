import { expect, test } from 'vitest'
import { newWorld, nextWeek } from '../../support/career'
import { clubKey } from '../../../src/career/world'
import { rosterProblems } from '../../../src/career/roster'
import { stepDay } from '../../../src/career/career'
import { fromJson, toJson } from '../../../src/save'
import { TEAMS } from '../../../src/data/teams'
import { ruleDecisions } from '../../../src/career/decisions'
import { SERVICE_DAYS_PER_YEAR } from '../../../src/career/rules'

test('시즌 하나: 불변식 유지, 시즌 끝 정리, 서비스 일수 상한, 비시즌 진행, 저장·불러오기', async () => {
  const w = newWorld(1)
  const rest = { kind: 'rest' } as const
  // 정규시즌 내내 MLB 클럽에 있던 선수(IL로 잠깐 빠져도 클럽엔 남는다)
  let always = null as Set<string> | null
  for (let day = 1; w.phase === 'season' && day < 400; day++) {
    await stepDay(w, rest, ruleDecisions, { fast: true })
    const mlb = new Set(TEAMS.flatMap(t => w.clubs[clubKey(t.id, 'MLB')]))
    always = always ? new Set([...always].filter(id => mlb.has(id))) : mlb
    if (day % 30 === 0) expect(rosterProblems(w)).toEqual([])
  }
  expect(w.phase).toBe('postseason')
  // 정규시즌 마지막 날 직후, 시즌 정산 전
  const st = Object.values(w.status)
  expect(st.every(s => s.seasonMlbDays <= SERVICE_DAYS_PER_YEAR)).toBe(true)
  expect([...always!].every(id => w.status[id].seasonMlbDays === SERVICE_DAYS_PER_YEAR)).toBe(true)

  for (let i = 0; i < 400 && w.phase !== 'offseason'; i++) await stepDay(w, rest, ruleDecisions, { fast: true })
  expect(w.phase).toBe('offseason')
  expect(rosterProblems(w)).toEqual([])
  for (const t of TEAMS) expect(w.clubs[clubKey(t.id, 'MLB')]).toHaveLength(26)
  for (const s of Object.values(w.status)) expect([s.il, s.minorDays, s.seasonMlbDays]).toEqual([null, 0, 0])

  const r = fromJson(toJson(w))
  expect(r.ok).toBe(true)
  if (r.ok) {
    expect(rosterProblems(r.world)).toEqual([])
    expect(r.world.forty).toEqual(w.forty)
    expect(r.world.status).toEqual(w.status)
  }

  const year = w.year
  for (let i = 0; i < 20 && w.phase === 'offseason'; i++) {
    const wk = w.offseasonWeek
    await nextWeek(w, ruleDecisions)
    if (wk !== 1) expect(rosterProblems(w)).toEqual([]) // 1주(은퇴)의 빈자리는 2주 재편에서 채워지는 설계
  }
  expect(w.phase).toBe('season')
  expect(w.year).toBe(year + 1)
}, 600_000)   // 시즌을 돈다: 느린 묶음
