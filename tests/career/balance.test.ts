import { expect, test } from 'vitest'
import { growPlayer } from '../../src/career/growth'
import { marketValue } from '../../src/career/market'
import { faOffers, openFreeAgency } from '../../src/career/my-contract'
import { arbFair } from '../../src/career/negotiation'
import { overall } from '../../src/career/overall'
import { ARB_MAX_K, MARKET_CAP_K, SERVICE_DAYS_PER_YEAR } from '../../src/career/rules'
import { createRng } from '../../src/sim/rng'
import { newWorld } from './fixtures'

const star = (w: ReturnType<typeof newWorld>, rating = 95) => {
  const p = w.players[w.me.playerId]
  Object.assign(p.bat, { contact: rating, power: rating, eye: rating, speed: rating, fielding: rating, arm: rating })
  p.age = 27
  return p
}

// 실제 MLB: 정점은 20대 후반, 30대에 내려온다. 매일 타격 훈련(한 시즌 약 186일)한 커리어
test('훈련만 열심히 해도 리그를 압도하지 않고, 30대 중반에는 내려온다', () => {
  const peaks: number[] = [], late: number[] = []
  for (let seed = 1; seed <= 20; seed++) {
    const w = newWorld(1), p = w.players[w.me.playerId], rng = createRng(seed)
    const path: number[] = []
    for (; p.age < 37; p.age++) {
      w.status[p.id].exp = { contact: 4 * 186, power: 4 * 186, eye: 3 * 186 }
      growPlayer(rng, w, p.id)
      path.push(overall(p))
    }
    peaks.push(Math.max(...path)); late.push(path.at(-1)!)
  }
  const mean = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length
  expect(mean(peaks)).toBeGreaterThan(58)
  expect(mean(peaks)).toBeLessThan(75)
  expect(mean(peaks) - mean(late)).toBeGreaterThan(2.5)
})

test('시장 가치와 조정 연봉에는 실제 기록만큼의 상한이 있다', () => {
  const w = newWorld(1)
  star(w)
  expect(marketValue(w, w.me.playerId)).toBe(MARKET_CAP_K)
  w.status[w.me.playerId].mlbDays = 5 * SERVICE_DAYS_PER_YEAR
  expect(arbFair(w)).toBe(ARB_MAX_K)
})

test('전 구단이 예산을 넘겨도 확실한 전력 보강에는 MLB 제안이 온다', () => {
  const w = newWorld(1)
  star(w)
  for (const ids of Object.values(w.forty)) for (const id of ids) w.status[id].contract = { salaryK: 20_000, yearsLeft: 3 }
  w.me.freeAgent = true
  openFreeAgency(w)
  expect(faOffers(w).length).toBeGreaterThan(0)
  expect(faOffers(w).every(t => !t.terms.minor && t.terms.salaryK > 10_000)).toBe(true)
})
