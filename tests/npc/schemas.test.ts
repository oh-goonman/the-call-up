import { parseFront, parseMedia, parseMedical, parsePosition , parseNegotiation } from '../../src/npc/schemas'
import type { PositionCandidate } from '../../src/career/positions'
import type { InjurySpec } from '../../src/career/world'

const spec: InjurySpec = { name: '햄스트링', severity: 'minor', minDays: 5, maxDays: 10 }
const cands: PositionCandidate[] = [{ kind: 'change', position: '2B', reason: 'misfit' }, { kind: 'expand', position: '1B', reason: 'opportunity' }]

test.each([[7, true], [5, true], [10, true], [4, false], [11, false], [7.5, false], ['7', false], [null, false]])('parseMedical: recoveryDays %s → %s', (d, ok) => {
  expect(parseMedical(spec)({ recoveryDays: d, line: '쉬세요' }) !== null).toBe(ok)
})
test('parseMedical: 객체가 아니면 null, 값만 받는다', () => {
  expect(parseMedical(spec)('x')).toBeNull(); expect(parseMedical(spec)([])).toBeNull()
  expect(parseMedical(spec)({ recoveryDays: 6 })).toEqual({ recoveryDays: 6 })
})
test('parseFront: MLB에서 promote, ROK에서 demote는 거부', () => {
  expect(parseFront('MLB', false)({ move: 'promote', line: 'a' })).toBeNull()
  expect(parseFront('ROK', false)({ move: 'demote', line: 'a' })).toBeNull()
  expect(parseFront('MLB', false)({ move: 'demote', line: 'a' })).toEqual({ move: 'demote' })
  expect(parseFront('AA', false)({ move: 'sideways', line: 'a' })).toBeNull()
})
test('parsePosition: -1은 권유 안 함, 범위 밖 인덱스는 거부, pick은 후보 객체 그대로', () => {
  expect(parsePosition(cands)({ pickIndex: -1, line: 'a' })).toEqual({ pick: null })
  expect(parsePosition(cands)({ pickIndex: 1, line: 'a' })!.pick).toBe(cands[1])
  expect(parsePosition(cands)({ pickIndex: 2, line: 'a' })).toBeNull()
  expect(parsePosition(cands)({ pickIndex: -2, line: 'a' })).toBeNull()
  expect(parsePosition([])({ pickIndex: 0, line: 'a' })).toBeNull()
})
test('parseMedia: ±5 이내 정수, 톤과 반대 방향은 거부, 대사는 받지 않는다', () => {
  expect(parseMedia('great')({ popularityDelta: 4, line: 'a' })).toEqual({ popularityDelta: 4 })
  expect(parseMedia('great')({ popularityDelta: 6 })).toBeNull()
  expect(parseMedia('great')({ popularityDelta: -1 })).toBeNull()
  expect(parseMedia('bad')({ popularityDelta: 2 })).toBeNull()
  expect(parseMedia('bad')({ popularityDelta: -5 })).not.toBeNull()
  expect(parseMedia('bad')({ popularityDelta: -2.5 })).toBeNull()
})

import { lineupSchema, parseLineup, swapOptions } from '../../src/npc/schemas'
import type { LineupCtx } from '../../src/career/decisions'

const batter = (id: string) => ({ id, name: id, position: 'SS' as const, bats: 'R' as const, contact: 50, power: 50, eye: 50, speed: 50, value: 50 })
const arm = (id: string) => ({ id, name: id, velocity: 50, stuff: 50, movement: 50, control: 50, command: 50, stamina: 50 })
const nine = Array.from({ length: 9 }, (_, i) => `p${i}`)
const ctx: LineupCtx = {
  order: nine.map(batter), myId: 'p0', bench: [{ ...batter('b1'), canPlay: ['SS'] }, { ...batter('b2'), canPlay: ['SS'] }],
  starters: [arm('s1'), arm('s2')], starterId: 's1', relievers: [arm('r1')],
}
const plan = { stealAggression: 50, closerId: 'r1' }
const answer = { swaps: [], heart: [5, 4, 3], lower: [9, 8, 7, 6], starterId: 's2', plan, }
const turned = [0, 1, 4, 3, 2, 8, 7, 6, 5].map(i => nine[i])

test('parseLineup: 고른 교체는 그 타순을 잇고, 타순은 3~5번과 6~9번 안에서만 바뀐다', () => {
  const parse = parseLineup(ctx)
  expect(parse(answer)).toEqual({ swaps: [], order: turned, starterId: 's2', plan })
  const [first] = swapOptions(ctx)   // p0 ↔ b1
  expect(parse({ ...answer, swaps: [first.key] })).toMatchObject({ swaps: [{ outId: 'p0', inId: 'b1' }], order: ['b1', ...turned.slice(1)] })
  for (const bad of [[3, 3, 4], [1, 2, 3], [3, 4], 'x', undefined])
    expect(parse({ ...answer, heart: bad, lower: bad })!.order).toEqual(nine)
})
test('parseLineup: 겹치거나 없는 교체는 빼고, 두 개까지만 받는다', () => {
  const options = swapOptions(ctx), key = (outId: string, inId: string) => options.find(o => o.outId === outId && o.inId === inId)!.key
  const swaps = [key('p0', 'b1'), key('p0', 'b2'), key('p1', 'b1'), 's999', 1, key('p1', 'b2'), key('p2', 'b1')]
  expect(parseLineup(ctx)({ ...answer, swaps })!.swaps).toEqual([{ outId: 'p0', inId: 'b1' }, { outId: 'p1', inId: 'b2' }])
  for (const bad of [undefined, 'x', {}]) expect(parseLineup(ctx)({ ...answer, swaps: bad })).toBeNull()
  expect(parseLineup(ctx)(null)).toBeNull()
})
test('swapOptions: 뺄 수 없는 선수와 못 보는 자리는 내놓지 않는다', () => {
  expect(swapOptions({ ...ctx, locked: ['p0'] }).map(o => o.outId)).not.toContain('p0')
  expect(swapOptions({ ...ctx, bench: [{ ...batter('c'), canPlay: ['C'] }] })).toEqual([])
})
test('parseLineup: 목록 밖 starterId는 null', () => {
  expect(parseLineup(ctx)({ ...answer, starterId: 'r1' })!.starterId).toBeNull()
})
test('parseLineup: closerId 빈 문자열은 null', () => {
  expect(parseLineup(ctx)({ ...answer, plan: { ...plan, closerId: '' } })!.plan).toEqual({ ...plan, closerId: null })
})
test('parseLineup: plan이 없으면 plan null, 타순은 유지', () => {
  for (const bad of [undefined, 'x', []])
    expect(parseLineup(ctx)({ ...answer, plan: bad })).toMatchObject({ order: turned, plan: null })
})
test('lineupSchema: 선발 후보가 없으면 빈 enum을 만들지 않는다', () => {
  expect(JSON.stringify(lineupSchema(ctx))).toContain('"enum":["s1","s2"]')
  expect(JSON.stringify(lineupSchema({ ...ctx, starters: [] }))).not.toContain('"enum":[]')
})

test('parseFront: trade는 canTrade일 때만 받는다', () => {
  expect(parseFront('AA', true)({ move: 'trade', line: 'a' })).toEqual({ move: 'trade' })
  expect(parseFront('AA', false)({ move: 'trade', line: 'a' })).toBeNull()
})

test('parseNegotiation: 모르는 action·정수 아님·0 이하를 거부한다', () => {
  const ok = { action: 'counter', salaryK: 800, years: 2, line: 'L' }
  expect(parseNegotiation(ok)).toEqual({ action: 'counter', salaryK: 800, years: 2 })
  for (const bad of [{ action: 'sign' }, { ...ok, action: 'sign' }, { ...ok, salaryK: 1.5 }, { ...ok, salaryK: 0 }, { ...ok, years: 0 }, null])
    expect(parseNegotiation(bad)).toBeNull()
})

