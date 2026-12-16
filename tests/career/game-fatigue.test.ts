import { expect, test } from 'vitest'
import { gameFatigue } from '../../src/career/status'
import { emptyBat, emptyPitch } from '../../src/career/world'

const bat = (o: object) => gameFatigue({ ...emptyBat(), ...o }, undefined)
const pitch = (o: object) => gameFatigue(undefined, { ...emptyPitch(), ...o })

test('야수 피로: 타석·범타·출루·도루 시도에 따라. 범타가 출루보다 무겁다', () => {
  expect(bat({ pa: 1, ab: 1 })).toBe(2)                       // 대타 무안타
  expect(bat({ pa: 4, ab: 4 })).toBe(4)                       // 4타수 무안타
  expect(bat({ pa: 4, ab: 4, h: 2 })).toBe(3)
  expect(bat({ pa: 4, ab: 4, h: 2, sb: 1 })).toBe(4)
  expect(bat({ pa: 4, ab: 1, h: 1, bb: 2, hbp: 1 })).toBe(3)   // 4타석 4출루
  expect(bat({})).toBe(1)                                      // 대수비·대주자
})
test('투수 피로: 투구 수·내보낸 주자·실점에 따라. 투수의 타석은 보지 않는다', () => {
  expect(pitch({ pitches: 5, outs: 1 })).toBe(2)
  expect(pitch({ pitches: 15 })).toBe(3)
  expect(pitch({ pitches: 30, h: 3, bb: 1, r: 3 })).toBe(7)
  expect(pitch({ pitches: 95, h: 5, bb: 2, r: 2 })).toBe(15)
  expect(gameFatigue({ ...emptyBat(), pa: 3, ab: 3 }, { ...emptyPitch(), pitches: 15 })).toBe(3)
})
