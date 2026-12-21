import { budgetWeights, FRONT_MONEY } from '../../src/career/front-money'
import { effectiveBudget, payroll, payrollRoom, teamBudget } from '../../src/career/market'
import { INITIAL_SPEND } from '../../src/career/rules'
import type { FrontStyle } from '../../src/career/staff'
import { TEAMS } from '../../src/data/teams'
import { newWorld } from './fixtures'

const STYLES = Object.keys(FRONT_MONEY) as FrontStyle[]

test('지출 의지는 예산으로 가중한 리그 평균이 1이다', () => {
  const w = budgetWeights(), total = Object.values(w).reduce((a, b) => a + b, 0)
  expect(STYLES.reduce((s, st) => s + FRONT_MONEY[st].spend * w[st], 0) / total).toBeCloseTo(1, 6)
})

test('빅마켓·윈나우는 많이 쓰고, 리빌딩·스몰마켓은 아낀다', () => {
  expect(FRONT_MONEY.bigMarket.spend).toBeGreaterThan(FRONT_MONEY.winNow.spend)
  expect(FRONT_MONEY.winNow.spend).toBeGreaterThan(FRONT_MONEY.data.spend)
  expect(FRONT_MONEY.smallMarket.spend).toBeGreaterThan(FRONT_MONEY.rebuild.spend)
  expect(FRONT_MONEY.bigMarket.spend).toBeGreaterThan(1); expect(FRONT_MONEY.rebuild.spend).toBeLessThan(1)
})

test('같은 구단이라도 성향에 따라 연봉 여력이 예산 배수만큼 달라진다', () => {
  const w = newWorld(1), team = 'KC'
  w.fronts = { [team]: { style: 'bigMarket', since: w.year } }; const big = payrollRoom(w, team)
  w.fronts[team] = { style: 'rebuild', since: w.year }; const low = payrollRoom(w, team)
  const b = teamBudget(w, team)
  expect(big - low).toBe(Math.round(b * FRONT_MONEY.bigMarket.spend) - Math.round(b * FRONT_MONEY.rebuild.spend))
  expect(effectiveBudget(w, team)).toBe(Math.round(b * FRONT_MONEY.rebuild.spend))
})

test('새 게임의 구단 연봉 총액: 지출 의지가 큰 구단이 더 높게 시작하고, 리그 전체는 거의 그대로다', () => {
  let actual = 0, base = 0
  const high: number[] = [], low: number[] = []
  for (const seed of [1, 2, 3]) {
    const w = newWorld(seed)
    for (const t of TEAMS) {
      const budget = teamBudget(w, t.id), pay = payroll(w, t.id)
      actual += pay; base += budget * INITIAL_SPEND
      // 선수 한 명의 연봉 상한 때문에 큰 구단은 목표 총액에 못 닿을 수 있어서 구단별 정확한 값 대신 집단 평균으로 본다
      ;(FRONT_MONEY[w.fronts![t.id].style].spend > 1 ? high : low).push(pay / (budget * INITIAL_SPEND))
    }
  }
  const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length
  expect(avg(high)).toBeGreaterThan(avg(low) + 0.05)
  expect(actual / base).toBeGreaterThan(0.95); expect(actual / base).toBeLessThan(1.05)
})
