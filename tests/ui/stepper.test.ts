import { expect, it } from 'vitest'
import { stepValue } from '../../src/ui/stepper'

it('한 칸씩 움직이고 범위를 넘지 않는다', () => {
  expect(stepValue('19', 1, { min: 16, max: 40 })).toBe('20')
  expect(stepValue('40', 1, { min: 16, max: 40 })).toBe('40')
  expect(stepValue('', 1, { min: 16, max: 40 })).toBe('16')
  expect(stepValue('1.25', 1, { min: 0, step: 0.1 })).toBe('1.35')
  expect(stepValue('0', -1, { min: 0, step: 0.1 })).toBe('0')
})
