import { BODY } from '../../src/sim/body'
import { createRng } from '../../src/sim/rng'
import { PLATE_Y, prepareThrow, throwPitch } from '../../src/sim/physics/throw'
import { aimOf, cellOf, framingShift, strikeChance, zoneDistance, zoneOf, BALL_R } from '../../src/sim/physics/strike-zone'
import { makeSide } from '../support/sim'

const pitcher = { ...makeSide(createRng(1), 't').startingPitcher, throws: 'R' as const, armSlot: 'three' as const }

test('구해 낸 처음 속도로 날리면 도착점에 닿고, 좌투수는 우투수의 좌우 거울이다', () => {
  const right = prepareThrow(pitcher), left = prepareThrow({ ...pitcher, throws: 'L' })
  const type = Object.keys(right.types)[0] as keyof typeof right.types
  const th = throwPitch(right, type, { x: 10, z: 80 }, createRng(3))
  const at = (i: 0 | 1 | 2, from: number) => from + th.v[i] * th.t + (th.a[i] * th.t * th.t) / 2
  expect(at(0, right.x) * 100).toBeCloseTo(th.x, 6)
  expect(at(1, right.y)).toBeCloseTo(PLATE_Y, 6)
  expect(at(2, right.z) * 100).toBeCloseTo(th.z, 6)
  expect(left.x).toBeCloseTo(-right.x, 9)
  expect(left.types[type]!.bx).toBeCloseTo(-right.types[type]!.bx, 9)
  expect(left.types[type]!.bz).toBeCloseTo(right.types[type]!.bz, 9)
})

test('제구·커맨드가 좋을수록 목표에 가깝게 던진다', () => {
  const miss = (r: number) => {
    const p = prepareThrow({ ...pitcher, pitch: { ...pitcher.pitch!, control: r, command: r } }), rng = createRng(9)
    const type = Object.keys(p.types)[0] as keyof typeof p.types
    return Array.from({ length: 2000 }, () => { const t = throwPitch(p, type, { x: 0, z: 75 }, rng); return Math.hypot(t.x, t.z - 75) }).reduce((a, b) => a + b, 0)
  }
  expect(miss(75)).toBeLessThan(miss(50))
  expect(miss(50)).toBeLessThan(miss(25))
})

test('존은 타자 키를 따라가고, 공이 조금이라도 걸치면 안이며, 칸의 가운데 3×3이 그 넓이다', () => {
  const z = zoneOf(BODY.height)
  expect(zoneOf(200).top).toBeGreaterThan(z.top)
  expect(zoneDistance(z.halfW + BALL_R - 0.01, 75, z)).toBeLessThan(0)
  expect(zoneDistance(z.halfW + BALL_R + 0.01, 75, z)).toBeGreaterThan(0)
  expect(cellOf(z.halfW + BALL_R - 0.01, z.top + BALL_R - 0.01, z)).toBe(8)
  expect(cellOf(z.halfW + BALL_R + 0.01, (z.top + z.bottom) / 2, z)).toBe(14)
  for (let c = 0; c < 25; c++) { const a = aimOf(c, z); expect(cellOf(a.x, a.z, z)).toBe(c) }
})

test('심판은 경계에서 반반, ±3cm에서 84/16%이고 프레이밍은 1cm를 넘지 않는다', () => {
  expect(strikeChance(0, 0, 3)).toBeCloseTo(0.5, 3)
  expect(strikeChance(-3, 0, 3)).toBeCloseTo(0.84, 2)
  expect(strikeChance(3, 0, 3)).toBeCloseTo(0.16, 2)
  expect([framingShift(50), framingShift(100), framingShift(0)]).toEqual([0, 1, -1])
})

test('구위·무브먼트가 좋으면 포심은 더 떠오르고 싱커·체인지업·스플리터·커브는 더 떨어지며, 숙련도가 낮으면 반대다', () => {
  const bz = (r: number, prof: number) => {
    const p = prepareThrow({ ...pitcher, pitch: { ...pitcher.pitch!, stuff: r, movement: r }, repertoire: { four: prof, two: prof, change: prof, splitter: prof, curve: prof } })
    return (t: 'four' | 'two' | 'change' | 'splitter' | 'curve') => p.types[t]!.bz
  }
  const good = bz(80, 70), mid = bz(50, 70), raw = bz(50, 20)
  expect(good('four')).toBeGreaterThan(mid('four'))
  expect(raw('four')).toBeLessThan(mid('four'))
  for (const t of ['two', 'change', 'splitter', 'curve'] as const) {
    expect(good(t)).toBeLessThan(mid(t))
    expect(raw(t)).toBeGreaterThan(mid(t))
  }
})
