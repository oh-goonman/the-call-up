import { TEAMS } from '../../src/data/teams'
import { marketValue, payroll, cbtTax, payrollRoom, salaryOf, teamBudget } from '../../src/career/market'
import { overall } from '../../src/career/overall'
import { isUtility } from '../../src/career/generate'
import { AGE_DECLINE_PER_YEAR, AGE_DECLINE_START, MARKET_BASE_OVERALL, MARKET_CAP_K, MARKET_EXP, MARKET_K, MINOR_LEVEL_SALARY_K, MIN_SALARY_K, TEAM_BUDGET_JITTER, TEAM_BUDGET_K, UTILITY_BONUS } from '../../src/career/rules'
import { newWorld } from './fixtures'
import { clubOf, type World } from '../../src/career/world'
import type { Level } from '../../src/data/teams'

import { FRONT_MONEY } from '../../src/career/front-money'

// 이 시험은 연봉 여력 공식 자체를 확인하므로 프런트 성향의 지출 의지를 없앤다(성향별 차이는 front-money.test.ts에서 본다)
for (const p of Object.values(FRONT_MONEY)) Object.assign(p, { spend: 1 })

type W = World
const NON_UTIL = { C: 100, '1B': 30, '2B': 30, '3B': 30, SS: 30, LF: 30, CF: 30, RF: 30 }
const UTIL = { C: 30, '1B': 30, '2B': 100, '3B': 30, SS: 100, LF: 100, CF: 30, RF: 30 }
/** 첫 타자를 능력치 전부 `r`, 나이 `age`, 비유틸리티(또는 유틸리티)로 고정한다. 성적이 없어 perfBonus는 0. */
function forge(w: W, r: number, age: number, util = false): string {
  const id = Object.keys(w.players).find(i => w.players[i].position !== 'P')!
  const p = w.players[id]
  w.players[id] = { ...p, age, bat: { ...p.bat, contact: r, power: r, eye: r, speed: r, fielding: r, arm: r }, posSkill: util ? UTIL : NON_UTIL }
  return id
}
const expected = (s: number, age: number) =>
  Math.round(Math.min(MARKET_CAP_K, MIN_SALARY_K + MARKET_K * Math.max(0, s) ** MARKET_EXP) * Math.max(0.2, 1 - AGE_DECLINE_PER_YEAR * Math.max(0, age - AGE_DECLINE_START)))

describe('marketValue', () => {
  it('overall 70 선수는 공식값(약 56,000)이고 범위 50,000~65,000 안', () => {
    const w = newWorld(), id = forge(w, 70, 28)
    expect(overall(w.players[id])).toBeCloseTo(70)
    expect(marketValue(w, id)).toBe(Math.round(MIN_SALARY_K + MARKET_K * (70 - MARKET_BASE_OVERALL) ** MARKET_EXP))
    expect(marketValue(w, id)).toBeGreaterThan(50000)
    expect(marketValue(w, id)).toBeLessThan(65000)
  })
  it('overall이 높을수록 값이 크다(단조), 정수, >= MIN', () => {
    const w = newWorld(), id = forge(w, 50, 28)
    let prev = 0
    for (const r of [30, 48, 50, 55, 60, 70, 80, 90]) {
      forge(w, r, 28)
      const v = marketValue(w, id)
      expect(Number.isInteger(v)).toBe(true)
      expect(v).toBe(expected(r - MARKET_BASE_OVERALL, 28))
      expect(v).toBeGreaterThanOrEqual(prev)
      prev = v
    }
  })
  it('s<=0이면 MIN', () => {
    const w = newWorld(), id = forge(w, 40, 28)
    expect(marketValue(w, id)).toBe(MIN_SALARY_K)
    forge(w, MARKET_BASE_OVERALL, 28)
    expect(marketValue(w, id)).toBe(MIN_SALARY_K)
  })
  it('나이 보정: 31세와 32세는 같고, 38세는 28세보다 낮고, 아주 늙으면 0.2배 하한', () => {
    const w = newWorld(), id = forge(w, 70, 31)
    const at = (age: number) => { forge(w, 70, age); return marketValue(w, id) }
    expect(at(31)).toBe(at(AGE_DECLINE_START))
    expect(at(AGE_DECLINE_START + 1)).toBeLessThan(at(AGE_DECLINE_START))
    expect(at(38)).toBe(expected(22, 38))
    expect(at(38)).toBeLessThan(at(28))
    const base = MIN_SALARY_K + MARKET_K * 22 ** MARKET_EXP
    expect(at(80)).toBe(Math.round(base * 0.2))
    expect(at(120)).toBe(Math.round(base * 0.2))
  })
  it('유틸리티 보너스가 값을 올린다(같은 선수, posSkill만 다름)', () => {
    const w = newWorld(), id = forge(w, 70, 28, false)
    const plain = marketValue(w, id)
    forge(w, 70, 28, true)
    expect(isUtility(w.players[id])).toBe(true)
    expect(marketValue(w, id)).toBe(expected(70 + UTILITY_BONUS - MARKET_BASE_OVERALL, 28))
    expect(marketValue(w, id)).toBeGreaterThan(plain)
  })
  it('평가는 월드를 바꾸지 않는다(stats 항목 생성 금지)', () => {
    const w = newWorld()
    const before = JSON.stringify(w)
    for (const id of Object.keys(w.players)) marketValue(w, id)
    expect(Object.keys(w.stats)).toEqual([])
    expect(JSON.stringify(w)).toBe(before)
  })
})

describe('salaryOf', () => {
  it('계약값, 40인 무계약은 MIN, 40인 밖은 MINOR', () => {
    const w = newWorld()
    const set = new Set(TEAMS.flatMap(t => w.forty[t.id]))
    const id = w.forty[TEAMS[0].id][0]
    w.status[id].contract = { salaryK: 1234, yearsLeft: 2 }
    expect(salaryOf(w, id)).toBe(1234)
    w.status[id].contract = null
    expect(salaryOf(w, id)).toBe(MIN_SALARY_K)
    const out = Object.keys(w.players).find(i => !set.has(i))
    expect(out).toBeDefined()
    w.status[out!].contract = null
    expect(salaryOf(w, out!)).toBe(MINOR_LEVEL_SALARY_K[clubOf(w, out!).split(':')[1] as Exclude<Level, 'MLB'>])
  })
})

describe('teamBudget / payroll', () => {
  it('30개 구단 범위·결정성·편차, 시드별로 다르고 연도가 지나도 불변', () => {
    const w = newWorld()
    const b = TEAMS.map(t => teamBudget(w, t.id))
    expect(b).toHaveLength(30)
    TEAMS.forEach((t, i) => expect(Math.abs(b[i] / TEAM_BUDGET_K[t.id] - 1)).toBeLessThanOrEqual(TEAM_BUDGET_JITTER))
    expect(TEAMS.map(t => teamBudget(w, t.id))).toEqual(b)
    expect(Math.max(...b)).toBeGreaterThan(Math.min(...b))
    expect(TEAMS.map(t => teamBudget(newWorld(2), t.id))).not.toEqual(b)
    w.year += 1
    expect(TEAMS.map(t => teamBudget(w, t.id))).toEqual(b)
  })
  it('payroll은 40인 연봉 합, 한 명 빼면 그만큼 감소, 40인 밖 계약은 제외, payrollRoom은 차', () => {
    const w = newWorld()
    const t = 'NYY'
    const sum = w.forty[t].reduce((s, id) => s + salaryOf(w, id), 0)
    expect(payroll(w, t)).toBe(sum)
    const set = new Set(TEAMS.flatMap(x => w.forty[x.id]))
    const outsider = Object.keys(w.players).find(i => !set.has(i))!
    w.status[outsider].contract = { salaryK: 99999, yearsLeft: 3 }
    expect(payroll(w, t)).toBe(sum)
    const gone = w.forty[t][0], before = payroll(w, t)
    w.forty[t] = w.forty[t].slice(1)
    expect(payroll(w, t)).toBe(before - salaryOf(w, gone))
    expect(payrollRoom(w, t)).toBe(teamBudget(w, t) - payroll(w, t) - cbtTax(w, t))
  })
})
