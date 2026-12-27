import { acceptOf, analyticsWeight, luckPoints, usageOf, USAGE_W } from '../../src/career/analytics'
import { emptyStat } from '../../src/career/world'
import { frontOf, managerOf } from '../../src/career/staff'
import { newWorld } from './fixtures'

const unlucky = (n = 200) => ({ ...emptyStat(), bat: { ...emptyStat().bat, pa: 400, xn: n, xw: n * 450, ww: n * 300 } })

test('활용도는 프런트 성향과 시장으로 정해지고 가중치는 1을 넘지 않는다', () => {
  const w = newWorld(1), t = w.me.teamId
  frontOf(w, t).style = 'data'; expect(usageOf(w, t)).not.toBe('thin')
  frontOf(w, t).style = 'traditional'; expect(['thin', 'normal']).toContain(usageOf(w, t))
  for (const s of ['data', 'traditional', 'winNow'] as const) { frontOf(w, t).style = s; expect(analyticsWeight(w, t, 'order')).toBeLessThanOrEqual(1) }
  expect(USAGE_W.deep).toBeGreaterThan(USAGE_W.thin)
})
test('같은 기록이라도 분석을 받아들이는 구단일수록 불운을 더 반영한다', () => {
  const w = newWorld(1), t = w.me.teamId, m = managerOf(w, t), f = frontOf(w, t)
  m.style.order = 'analytic'; f.style = 'data'
  // 상한(1)에 닿지 않는 크기의 불운으로 견준다
  const high = luckPoints(w, unlucky(40), false, t), hiAcc = acceptOf(w, t, 'order')
  m.style.order = 'classic'; f.style = 'traditional'
  const low = luckPoints(w, unlucky(40), false, t)
  expect(high).toBeGreaterThan(low); expect(low).toBeGreaterThanOrEqual(0); expect(hiAcc).toBeGreaterThan(acceptOf(w, t, 'order'))
  expect(high).toBeLessThanOrEqual(1)
})
test('행운이면 깎고 타구 기록이 없으면 0, 투수는 부호가 반대다', () => {
  const w = newWorld(1), t = w.me.teamId
  const lucky = { ...emptyStat(), bat: { ...emptyStat().bat, pa: 400, xn: 200, xw: 60_000, ww: 90_000 } }
  expect(luckPoints(w, lucky, false, t)).toBeLessThan(0)
  expect(luckPoints(w, emptyStat(), false, t)).toBe(0)
  const p = { ...emptyStat(), pitch: { ...emptyStat().pitch, bf: 400, xn: 200, xw: 60_000, ww: 90_000 } }
  expect(luckPoints(w, p, true, t)).toBeGreaterThan(0)
})
