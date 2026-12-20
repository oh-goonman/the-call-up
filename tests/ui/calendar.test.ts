import { expect, test } from 'vitest'
import { leadingBlanks } from '../../src/ui/calendar'

test('달력은 월요일부터 시작해 1일 앞을 비운다', () => {
  expect(leadingBlanks(2027, 3)).toBe(0) // 월요일
  expect(leadingBlanks(2027, 4)).toBe(3) // 목요일
  expect(leadingBlanks(2027, 8)).toBe(6) // 일요일
})
