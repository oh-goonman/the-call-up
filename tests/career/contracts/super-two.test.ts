import { expect, test } from 'vitest'
import { settleContracts } from '../../../src/career/contracts'
import { arbEligible } from '../../../src/career/roster'
import { SERVICE_DAYS_PER_YEAR } from '../../../src/career/rules'
import { TEAMS } from '../../../src/data/teams'
import { newWorld } from '../../support/career'

/** 40인 앞 100명만 서비스 2년(뒤로 갈수록 길다), 나머지는 0 */
function twoYear() {
  const w = newWorld(1)
  const ids = TEAMS.flatMap(t => w.forty[t.id])
  for (const id of ids) w.status[id].mlbDays = 0
  const two = ids.slice(0, 100)
  two.forEach((id, i) => { w.status[id].mlbDays = 2 * SERVICE_DAYS_PER_YEAR + i })
  return { w, ids, two }
}

test('2년차 상위 22%만 한 해 일찍 연봉 조정 대상이다', () => {
  const { w, two } = twoYear()
  expect(two.filter(id => arbEligible(w, id))).toHaveLength(22)
  expect(arbEligible(w, two[99])).toBe(true)
  expect(arbEligible(w, two[0])).toBe(false)
  w.status[two[0]].mlbDays = 3 * SERVICE_DAYS_PER_YEAR
  expect(arbEligible(w, two[0])).toBe(true)
})

test('2년차가 없는 해에도 판정과 정산이 끝난다', () => {
  const { w, ids } = twoYear()
  for (const id of ids) w.status[id].mlbDays = 0
  expect(ids.some(id => arbEligible(w, id))).toBe(false)
  expect(() => settleContracts(w)).not.toThrow()
})

test('정산에서 슈퍼 투는 조정을 받고 나머지 2년차는 받지 않는다', () => {
  const { w, two } = twoYear()
  const mine = w.me.playerId
  const [top, low] = [two[99], two[0]]
  expect([top, low]).not.toContain(mine)
  for (const id of [top, low]) w.status[id].contract = { salaryK: 800, yearsLeft: 1 }
  const r = settleContracts(w)
  expect(r.arbitrated).toContain(top)
  expect(r.arbitrated).not.toContain(low)
})
