import { createRng, rngFromState, randInt, pickWeighted, normal } from '../../src/sim/rng'

test('같은 시드는 같은 수열', () => {
  const a = createRng(42), b = createRng(42)
  expect([a.next(), a.next(), a.next()]).toEqual([b.next(), b.next(), b.next()])
})
test('다른 시드는 다른 수열', () => {
  expect(createRng(1).next()).not.toBe(createRng(2).next())
})
test('상태에서 복원하면 이어지는 수열이 같다', () => {
  const a = createRng(7); a.next(); a.next()
  const b = rngFromState(a.getState())
  expect([a.next(), a.next()]).toEqual([b.next(), b.next()])
})
test('randInt는 양끝 포함, pickWeighted는 가중치 0인 항목을 고르지 않는다', () => {
  const r = createRng(3)
  const ints = new Set(Array.from({ length: 2000 }, () => randInt(r, 1, 3)))
  expect([...ints].sort()).toEqual([1, 2, 3])
  for (let i = 0; i < 500; i++) expect(pickWeighted(r, { a: 1, b: 0 })).toBe('a')
})
test('normal의 평균과 표준편차', () => {
  const r = createRng(5)
  const xs = Array.from({ length: 20000 }, () => normal(r, 50, 7))
  const m = xs.reduce((s, x) => s + x, 0) / xs.length
  const sd = Math.sqrt(xs.reduce((s, x) => s + (x - m) ** 2, 0) / xs.length)
  expect(m).toBeCloseTo(50, 0); expect(sd).toBeGreaterThan(6.5); expect(sd).toBeLessThan(7.5)
})

import { hashSeed } from '../../src/sim/rng'
test('hashSeed는 결정적이고 인자가 다르면 값이 다르다', () => {
  expect(hashSeed(1, 'a', 3)).toBe(hashSeed(1, 'a', 3))
  const set = new Set<number>()
  for (let i = 0; i < 200; i++) set.add(hashSeed(5, 2027, i, 'MLB', 'BOS', 'NYY'))
  expect(set.size).toBe(200)
  expect(hashSeed(1, 'ab')).not.toBe(hashSeed(1, 'a', 'b')) // 경계가 달라도 구분
  expect(Number.isInteger(hashSeed(1))).toBe(true); expect(hashSeed('x')).toBeGreaterThanOrEqual(0)
})
