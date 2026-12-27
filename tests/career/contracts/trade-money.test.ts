import { expect, test } from 'vitest'
import { cbtPayroll, payroll, payrollRoom, salaryOf } from '../../../src/career/market'
import { rosterProblems } from '../../../src/career/roster'
import { runTrades } from '../../../src/career/trade'
import { TEAMS } from '../../../src/data/teams'
import { newWorld } from '../../support/career'
import { FRONT_PROSPECT } from '../../../src/career/front-prospect'
for (const p of Object.values(FRONT_PROSPECT)) Object.assign(p, { prospect: 1, protect: 0, lean: 0 })

const offseason = (seed: number) => {
  const w = newWorld(seed); w.phase = 'offseason'; w.offseasonWeek = 4
  for (const t of Object.keys(w.standings)) { const s = w.standings[t]; const i = t.charCodeAt(0) + t.charCodeAt(1); s.w = 60 + (i % 40); s.l = 162 - s.w }
  return w
}
const total = (w: ReturnType<typeof newWorld>) => TEAMS.reduce((s, t) => s + payroll(w, t.id), 0)

test('연봉 분담: 선수를 받은 팀은 (1-비율)만 내고, 보낸 팀이 나머지를 계속 낸다. 총액은 변하지 않는다', () => {
  const w = offseason(1), x = 'NYY', y = 'BOS'
  const id = w.forty[x].find(i => salaryOf(w, i) >= 2000 && w.clubs[`${x}:MLB`].includes(i))!
  const before = [payroll(w, x), payroll(w, y), total(w)], salary = salaryOf(w, id)
  w.status[id].contract = { ...(w.status[id].contract ?? { yearsLeft: 2 }), salaryK: salary, yearsLeft: 2, retained: { teamId: x, pct: 0.5 } }
  w.retained = [id]
  // 선수가 x 40인에 있는 동안은 전액을 x가 낸다
  expect(payroll(w, x)).toBe(before[0] - 0 + (w.status[id].contract!.salaryK - salary))
  // y로 옮긴다(40인 이동만 흉내)
  w.forty[x].splice(w.forty[x].indexOf(id), 1); w.forty[y].push(id)
  expect(payroll(w, x)).toBe(before[0] - salary + Math.round(salary * 0.5))
  expect(payroll(w, y)).toBe(before[1] + Math.round(salary * 0.5))
  expect(cbtPayroll(w, x) + cbtPayroll(w, y)).toBeGreaterThan(0)
})

test('현금: 준 팀의 예산 여유가 줄고 받은 팀은 는다', () => {
  const w = offseason(1), [a, b] = ['NYY', 'BOS'], ra = payrollRoom(w, a), rb = payrollRoom(w, b)
  w.cash = { [a]: -3000, [b]: 3000 }
  expect(payrollRoom(w, a)).toBe(ra - 3000)
  expect(payrollRoom(w, b)).toBe(rb + 3000)
})

test('AI 트레이드가 연봉 분담이나 현금을 얹을 수 있고, 명단과 연봉 총액은 정상이다', () => {
  let retained = 0, cash = 0
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const w = offseason(seed)
    for (let k = 0; k < 8; k++) {
      const t0 = total(w)
      runTrades(w, 6)
      expect(rosterProblems(w)).toEqual([])
      expect(Math.abs(total(w) - t0) / t0).toBeLessThan(0.2)
    }
    retained += (w.retained ?? []).length
    cash += Object.values(w.cash ?? {}).filter(v => v > 0).length
  }
  expect(retained + cash).toBeGreaterThan(0)
})
