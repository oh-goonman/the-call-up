import { expect, test } from 'vitest'
import { radius } from '../../src/ui/radar'

test('능력치 육각 차트: 20은 중심, 80은 바깥 끝, 범위 밖은 끝에 붙는다', () => {
  expect(radius(20)).toBe(0)
  expect(radius(50)).toBeCloseTo(radius(80) / 2)
  expect(radius(95)).toBe(radius(80))
  expect(radius(5)).toBe(0)
})
