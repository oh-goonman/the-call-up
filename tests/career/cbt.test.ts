import { expect, test } from 'vitest'
import { newWorld } from './fixtures'
import { stepDay } from '../../src/career/career'
import { ruleDecisions } from '../../src/career/decisions'
import { cbtPayroll, cbtTax, payroll, payrollRoom, teamBudget } from '../../src/career/market'
import { seedPostseason } from '../../src/career/postseason'
import { CBT_HARD_OVER_K, CBT_THRESHOLD_K, MIN_SALARY_K } from '../../src/career/rules'
import { SAVE_VERSION, type World } from '../../src/career/world'
import { fromJson, toJson } from '../../src/save'

import { FRONT_MONEY } from '../../src/career/front-money'

// 이 시험은 연봉 여력 공식 자체를 확인하므로 프런트 성향의 지출 의지를 없앤다(성향별 차이는 front-money.test.ts에서 본다)
for (const p of Object.values(FRONT_MONEY)) Object.assign(p, { spend: 1 })

/** 팀의 40인 총액을 정확히 total로 맞춘다. */
function setPayroll(w: World, teamId: string, total: number): void {
  const [first, ...rest] = w.forty[teamId]
  for (const id of rest) w.status[id].contract = { salaryK: MIN_SALARY_K, yearsLeft: 2 }
  w.status[first].contract = { salaryK: total - rest.length * MIN_SALARY_K, yearsLeft: 2 }
}

test('사치세: 구간마다 더 매기고, 연속으로 넘으면 세율이 오른다', () => {
  const w = newWorld()
  setPayroll(w, 'NYY', CBT_THRESHOLD_K + 70_000)
  expect(cbtTax(w, 'NYY')).toBe(14_000 + 2_400 + 8_500 + 6_000)
  w.cbtStreak = { NYY: 1 }
  expect(cbtTax(w, 'NYY')).toBe(21_000 + 2_400 + 9_000 + 6_000)
  w.cbtStreak = { NYY: 5 }
  expect(cbtTax(w, 'NYY')).toBe(35_000 + 2_400 + 9_000 + 6_000)
})

test('사치세: 기준 이하는 0, 초과분의 20%가 payrollRoom에서 빠지고, 지급 유예는 현재 가치', () => {
  const w = newWorld()
  setPayroll(w, 'NYY', CBT_THRESHOLD_K)
  expect(cbtTax(w, 'NYY')).toBe(0)
  expect(payrollRoom(w, 'NYY')).toBe(teamBudget(w, 'NYY') - payroll(w, 'NYY'))
  setPayroll(w, 'NYY', CBT_THRESHOLD_K + 10_000)
  expect(cbtTax(w, 'NYY')).toBe(2_000)
  expect(payrollRoom(w, 'NYY')).toBe(teamBudget(w, 'NYY') - payroll(w, 'NYY') - 2_000)
  w.status[w.forty.NYY[0]].contract!.deferPct = 0.5
  expect(cbtPayroll(w, 'NYY')).toBeLessThan(payroll(w, 'NYY'))
  expect(Number.isInteger(cbtPayroll(w, 'NYY'))).toBe(true)
})

test('저장: v9는 version, extraPicks·cbtPenalty가 없는 v10은 invalid', () => {
  const w = newWorld()
  expect(SAVE_VERSION).toBe(10)
  expect([w.extraPicks, w.cbtPenalty]).toEqual([[], []])
  const obj = JSON.parse(toJson(w))
  expect(fromJson(JSON.stringify({ ...obj, version: 9 }))).toEqual({ ok: false, reason: 'version' })
  for (const k of ['extraPicks', 'cbtPenalty']) {
    expect(fromJson(JSON.stringify({ ...obj, [k]: undefined }))).toEqual({ ok: false, reason: 'invalid' })
  }
})

test('시즌 종료: 크게 초과한 팀만 cbtPenalty, 내 팀이 세금 대상이면 뉴스', async () => {
  const w = newWorld()
  const mine = w.me.teamId
  const [hard, edge] = Object.keys(w.forty).filter(t => t !== mine)
  for (const t of Object.keys(w.forty)) setPayroll(w, t, CBT_THRESHOLD_K)
  setPayroll(w, mine, CBT_THRESHOLD_K + 10_000)
  setPayroll(w, hard, CBT_THRESHOLD_K + CBT_HARD_OVER_K + 1)
  setPayroll(w, edge, CBT_THRESHOLD_K + CBT_HARD_OVER_K)
  w.phase = 'postseason'
  w.postseason = { ...seedPostseason(w), round: 'done' }
  await stepDay(w, { kind: 'rest' }, ruleDecisions, { fast: true })
  expect(w.phase).toBe('offseason')
  expect(w.cbtPenalty).toEqual([hard])
  expect(w.cbtStreak).toMatchObject({ [mine]: 1, [hard]: 1 })
  expect(w.news.map(n => n.text)).toContain('사치세: 200만 달러')
})
