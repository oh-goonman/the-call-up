import { PLATOON, platoonDelta, platoonSens } from '../../src/sim/platoon'

const b = (id: string, bats: 'L' | 'R' | 'S') => ({ id, bats })

test('같은 손은 불리하고 반대 손은 유리하며, 스위치 타자는 영향이 없다', () => {
  expect(platoonDelta(b('a', 'R'), { throws: 'R' })).toBeLessThan(0); expect(platoonDelta(b('a', 'R'), { throws: 'L' })).toBeGreaterThan(0)
  expect(platoonDelta(b('a', 'L'), { throws: 'L' })).toBeLessThan(0); expect(platoonDelta(b('a', 'L'), { throws: 'R' })).toBeGreaterThan(0)
  expect(platoonDelta(b('a', 'S'), { throws: 'R' })).toBe(0)
})

test('좌타자가 우타자보다 크게 흔들리고, 선수마다 민감도가 다르며 평균은 1이다', () => {
  expect(PLATOON.L.opposite - PLATOON.L.same).toBeGreaterThan(PLATOON.R.opposite - PLATOON.R.same)
  const sens = Array.from({ length: 4000 }, (_, i) => platoonSens(`p${i}`))
  expect(Math.min(...sens)).toBeGreaterThanOrEqual(0.6); expect(Math.max(...sens)).toBeLessThanOrEqual(1.4)
  expect(sens.reduce((s, x) => s + x, 0) / sens.length).toBeCloseTo(1, 1)
})

test('리그의 좌우 비율로 가중한 평균 가감은 0에 가깝다', () => {
  const bats = { R: 0.6, L: 0.32 } as const, thr = { R: 0.72, L: 0.28 } as const
  let mean = 0
  for (const x of ['R', 'L'] as const) for (const y of ['R', 'L'] as const) mean += bats[x] * thr[y] * (x === y ? PLATOON[x].same : PLATOON[x].opposite)
  expect(Math.abs(mean)).toBeLessThan(0.1)
})
