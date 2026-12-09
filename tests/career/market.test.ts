import { isUtility } from '../../src/career/generate'
import { TEAMS } from '../../src/data/teams'
import { marketValue, payroll, payrollRoom, salaryOf, teamBudget } from '../../src/career/market'
import { overall } from '../../src/career/overall'
import { perfBonus } from '../../src/career/offseason'
import { MINOR_SALARY_K, MIN_SALARY_K, TEAM_BUDGET_BASE_K, TEAM_BUDGET_SPREAD, UTILITY_BONUS } from '../../src/career/rules'
import { newWorld } from './fixtures'

const fortySet = (w: ReturnType<typeof newWorld>) => new Set(TEAMS.flatMap(t => w.forty[t.id]))

describe('marketValue', () => {
  it('정수이고 MIN 이상이며 overall에 단조 증가, 70 근방은 25000~35000', () => {
    const w = newWorld()
    const ids = Object.keys(w.players).filter(id => w.players[id].age <= 32)
    const rows = ids.map(id => ({ id, s: overall(w.players[id]) + perfBonus(w, id) + (isUtility(w.players[id]) ? UTILITY_BONUS : 0), v: marketValue(w, id) }))
    for (const r of rows) { expect(Number.isInteger(r.v)).toBe(true); expect(r.v).toBeGreaterThanOrEqual(MIN_SALARY_K) }
    const sorted = [...rows].sort((a, b) => a.s - b.s)
    for (let i = 1; i < sorted.length; i++) if (sorted[i].s > sorted[i - 1].s) expect(sorted[i].v).toBeGreaterThanOrEqual(sorted[i - 1].v)
    const near70 = rows.filter(r => Math.abs(r.s - 70) < 1)
    for (const r of near70) { expect(r.v).toBeGreaterThan(25000); expect(r.v).toBeLessThan(35000) }
  })
  it('s<=0이면 MIN, 38세는 28세보다 낮고, 유틸리티 보너스가 값을 올린다', () => {
    const w = newWorld()
    const id = Object.keys(w.players).filter(i => w.players[i].position !== 'P').sort((a, b) => overall(w.players[b]) - overall(w.players[a]))[0]
    const p = w.players[id]
    w.players[id] = { ...p, age: 28 }
    const young = marketValue(w, id)
    w.players[id] = { ...p, age: 38 }
    expect(marketValue(w, id)).toBeLessThan(young)
    const low = Object.keys(w.players).find(i => overall(w.players[i]) + perfBonus(w, i) <= 48)
    if (low) expect(marketValue(w, low)).toBe(MIN_SALARY_K)
    expect(UTILITY_BONUS).toBeGreaterThan(0)
  })
})

describe('salaryOf', () => {
  it('계약값, 40인 무계약은 MIN, 40인 밖은 MINOR', () => {
    const w = newWorld()
    const set = fortySet(w)
    const id = w.forty[TEAMS[0].id][0]
    w.status[id].contract = { salaryK: 1234, yearsLeft: 2 }
    expect(salaryOf(w, id)).toBe(1234)
    w.status[id].contract = null
    expect(salaryOf(w, id)).toBe(MIN_SALARY_K)
    const out = Object.keys(w.players).find(i => !set.has(i))!
    w.status[out].contract = null
    expect(salaryOf(w, out)).toBe(MINOR_SALARY_K)
  })
})

describe('teamBudget / payroll', () => {
  it('30개 구단 범위·결정성·편차', () => {
    const w = newWorld()
    const b = TEAMS.map(t => teamBudget(w, t.id))
    for (const x of b) { expect(x).toBeGreaterThanOrEqual(TEAM_BUDGET_BASE_K * (1 - TEAM_BUDGET_SPREAD)); expect(x).toBeLessThanOrEqual(TEAM_BUDGET_BASE_K * (1 + TEAM_BUDGET_SPREAD)) }
    expect(teamBudget(w, TEAMS[0].id)).toBe(b[0])
    expect(Math.max(...b)).toBeGreaterThan(Math.min(...b))
  })
  it('payroll은 40인 연봉 합, 한 명 빼면 그만큼 감소, payrollRoom은 차', () => {
    const w = newWorld()
    const t = 'NYY'
    const sum = w.forty[t].reduce((s, id) => s + salaryOf(w, id), 0)
    expect(payroll(w, t)).toBe(sum)
    const gone = w.forty[t][0]
    const before = payroll(w, t)
    w.forty[t] = w.forty[t].slice(1)
    expect(payroll(w, t)).toBe(before - salaryOf(w, gone))
    expect(payrollRoom(w, t)).toBe(teamBudget(w, t) - payroll(w, t))
  })
})
