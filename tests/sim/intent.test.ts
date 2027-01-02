import { aimFor, goalOf, pitchesAround, pickIntent, COMMAND_SHARE } from '../../src/sim/physics/intent'
import { zoneOf } from '../../src/sim/physics/strike-zone'
import { createRng } from '../../src/sim/rng'
import type { Player } from '../../src/sim/types'

const zone = zoneOf(185), none = { zone: 0, heart: 0 }
const batter = (v: number) => ({ bat: { contact: v, power: v } }) as unknown as Player

test('볼카운트가 몰리면 넣는 공(제구), 2스트라이크 노볼이면 커맨드 공만 던진다', () => {
  const rng = createRng(1), at = (b: number, s: number) => new Set(Array.from({ length: 200 }, () => pickIntent(b, s, false, undefined, none, rng)))
  expect([...at(3, 0)]).toEqual(['get'])
  expect(COMMAND_SHARE.get).toBe(0)
  for (const i of at(0, 2)) expect(COMMAND_SHARE[i]).toBe(1)
})
test('상황: 1루 주자면 땅볼, 3루 주자만이면 삼진·팝업, 1루가 비고 득점권에 주자가 있으며 다음 타자가 약하면 피해 간다', () => {
  const on = { on1: false, on2: false, on3: false, outs: 0 }
  expect(goalOf({ ...on, on1: true, on3: true })).toBe('ground')
  expect(goalOf({ ...on, on3: true })).toBe('strikeout')
  expect(goalOf({ ...on, on1: true, outs: 2 })).toBeUndefined()
  expect(pitchesAround(batter(70), { ...on, on2: true, next: batter(45) })).toBe(true)
  expect(pitchesAround(batter(70), { ...on, next: batter(45) })).toBe(false)
  expect(pitchesAround(batter(70), { ...on, on1: true, next: batter(45) })).toBe(false)
})
test('좌우는 투수 손을 따라 뒤집히고, 피해 가는 공은 타자 바깥쪽이다', () => {
  const aim = (throws: 'L' | 'R', left = false, intent: 'count' | 'around' = 'count') => aimFor(intent, { type: 'slider', throws, left, zone, cause: none }, createRng(2))
  expect(aim('R').x).toBe(-aim('L').x)
  expect(aim('R').x).toBeGreaterThan(0)
  expect(aim('R', false, 'around').x).toBeGreaterThan(zone.halfW)
  expect(aim('R', true, 'around').x).toBeLessThan(-zone.halfW)
})
