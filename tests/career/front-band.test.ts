import { expect, test } from 'vitest'
import { nextBand } from '../../src/career/opinion'

test('프런트 한마디의 구간은 경계를 확실히 넘어야 바뀐다', () => {
  expect([nextBand(0, 1.1), nextBand(0, 1.4), nextBand(1, 0.8), nextBand(1, 0.6)]).toEqual([0, 1, 1, 0])
  expect([nextBand(0, -1.2), nextBand(0, -1.4), nextBand(-1, -0.8), nextBand(0, 2.5)]).toEqual([0, -1, -1, 2])
})
