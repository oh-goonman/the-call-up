import { expect, test } from 'vitest'
import { trustBand } from '../../src/ui/trust-face'

test('신뢰도 구간: 0~19 매우 낮음, 20~39 낮음, 40~59 보통, 60~79 높음, 80~100 매우 높음', () => {
  const at = (t: number) => trustBand(t).band
  expect([0, 19, 20, 39, 40, 59, 60, 79, 80, 100].map(at)).toEqual(['worst', 'worst', 'bad', 'bad', 'normal', 'normal', 'good', 'good', 'best', 'best'])
  expect(trustBand(50).label).toBe('보통')
})
