import { cleanLine, parseCoach, parseFront, parseMedia, parseMedical, parsePosition , parseNegotiation, parseTalk } from '../../src/npc/schemas'
import type { PositionCandidate } from '../../src/career/positions'
import type { InjurySpec } from '../../src/career/world'

const spec: InjurySpec = { name: '햄스트링', severity: 'minor', minDays: 5, maxDays: 10 }
const cands: PositionCandidate[] = [{ kind: 'change', position: '2B', reason: 'misfit' }, { kind: 'expand', position: '1B', reason: 'opportunity' }]

test('cleanLine: 여러 줄은 한 줄로, 80자로 자르고, 빈 값·비문자열은 null', () => {
  expect(cleanLine('  안녕\n  하세요 ')).toBe('안녕 하세요')
  expect(cleanLine('가'.repeat(100))!.length).toBe(80)
  expect(cleanLine('   ')).toBeNull(); expect(cleanLine(3)).toBeNull(); expect(cleanLine(undefined)).toBeNull()
})
test.each([[7, true], [5, true], [10, true], [4, false], [11, false], [7.5, false], ['7', false], [null, false]])('parseMedical: recoveryDays %s → %s', (d, ok) => {
  expect(parseMedical(spec)({ recoveryDays: d, line: '쉬세요' }) !== null).toBe(ok)
})
test('parseMedical: 객체가 아니면 null, 대사가 없으면 line은 빈 문자열', () => {
  expect(parseMedical(spec)('x')).toBeNull(); expect(parseMedical(spec)([])).toBeNull()
  expect(parseMedical(spec)({ recoveryDays: 6 })).toEqual({ recoveryDays: 6, line: '' })
})
test('parseCoach: 선수가 가진 능력치만 통과(투수에게 타격 능력치는 거부)', () => {
  expect(parseCoach(['velocity', 'stuff'])({ rating: 'stuff', line: 'a' })).toEqual({ rating: 'stuff', line: 'a' })
  expect(parseCoach(['velocity', 'stuff'])({ rating: 'power', line: 'a' })).toBeNull()
  expect(parseCoach(['velocity'])({ rating: 'nope', line: 'a' })).toBeNull()
})
test('parseFront: MLB에서 promote, ROK에서 demote는 거부', () => {
  expect(parseFront('MLB', false)({ move: 'promote', line: 'a' })).toBeNull()
  expect(parseFront('ROK', false)({ move: 'demote', line: 'a' })).toBeNull()
  expect(parseFront('MLB', false)({ move: 'demote', line: 'a' })).toEqual({ move: 'demote', line: 'a' })
  expect(parseFront('AA', false)({ move: 'sideways', line: 'a' })).toBeNull()
})
test('parsePosition: -1은 권유 안 함, 범위 밖 인덱스는 거부, pick은 후보 객체 그대로', () => {
  expect(parsePosition(cands)({ pickIndex: -1, line: 'a' })).toEqual({ pick: null, line: 'a' })
  expect(parsePosition(cands)({ pickIndex: 1, line: 'a' })!.pick).toBe(cands[1])
  expect(parsePosition(cands)({ pickIndex: 2, line: 'a' })).toBeNull()
  expect(parsePosition(cands)({ pickIndex: -2, line: 'a' })).toBeNull()
  expect(parsePosition([])({ pickIndex: 0, line: 'a' })).toBeNull()
})
test('parseMedia: ±5 이내 정수, 톤과 반대 방향은 거부', () => {
  expect(parseMedia('great')({ popularityDelta: 4, line: 'a' })).toEqual({ popularityDelta: 4, line: 'a' })
  expect(parseMedia('great')({ popularityDelta: 6, line: 'a' })).toBeNull()
  expect(parseMedia('great')({ popularityDelta: -1, line: 'a' })).toBeNull()
  expect(parseMedia('bad')({ popularityDelta: 2, line: 'a' })).toBeNull()
  expect(parseMedia('bad')({ popularityDelta: -5, line: 'a' })).not.toBeNull()
  expect(parseMedia('bad')({ popularityDelta: -2.5, line: 'a' })).toBeNull()
})

import { lineupSchema, parseLineup } from '../../src/npc/schemas'
import type { LineupCtx } from '../../src/career/decisions'

const batter = (id: string) => ({ id, name: id, position: 'SS' as const, bats: 'R' as const, contact: 50, power: 50, eye: 50, speed: 50, value: 50 })
const arm = (id: string) => ({ id, name: id, velocity: 50, stuff: 50, movement: 50, control: 50, stamina: 50 })
const nine = Array.from({ length: 9 }, (_, i) => `p${i}`)
const ctx: LineupCtx = {
  order: nine.map(batter), myId: 'p0', bench: [{ ...batter('b1'), canPlay: ['SS'] }, { ...batter('b2'), canPlay: ['SS'] }],
  starters: [arm('s1'), arm('s2')], starterId: 's1', relievers: [arm('r1')],
}
const plan = { stealAggression: 50, closerId: 'r1' }
const answer = { swaps: [], order: [...nine].reverse(), starterId: 's2', plan, line: 'x' }

test('parseLineup: 교체 뒤 9명의 순열만 통과', () => {
  const parse = parseLineup(ctx)
  expect(parse(answer)).toEqual(answer)
  const swaps = [{ outId: 'p0', inId: 'b1' }]
  const swapped = ['b1', ...nine.slice(1)]
  expect(parse({ ...answer, swaps, order: swapped })!.order).toEqual(swapped)
  expect(parse({ ...answer, swaps })).toBeNull() // 교체 전 id가 남은 order
  for (const order of [['p0', ...nine.slice(0, 8)], nine.slice(1), [...nine.slice(1), 'z'], [...nine.slice(1), 3], 'abc'])
    expect(parse({ ...answer, order })).toBeNull()
})
test('parseLineup: swaps는 목록 안의 중복 없는 객체 배열이어야 한다', () => {
  const dupOut = [{ outId: 'p0', inId: 'b1' }, { outId: 'p0', inId: 'b2' }]
  const dupIn = [{ outId: 'p0', inId: 'b1' }, { outId: 'p1', inId: 'b1' }]
  for (const swaps of [undefined, 'x', {}, [null], [1], [{ outId: 'p0' }], [{ outId: 'b1', inId: 'b2' }], [{ outId: 'p0', inId: 'p1' }], dupOut, dupIn])
    expect(parseLineup(ctx)({ ...answer, swaps })).toBeNull()
  expect(parseLineup(ctx)(null)).toBeNull()
})
test('parseLineup: 목록 밖 starterId는 null', () => {
  expect(parseLineup(ctx)({ ...answer, starterId: 'r1' })!.starterId).toBeNull()
})
test('parseLineup: closerId 빈 문자열은 null', () => {
  expect(parseLineup(ctx)({ ...answer, plan: { ...plan, closerId: '' } })!.plan).toEqual({ ...plan, closerId: null })
})
test('parseLineup: plan이 없으면 plan null, 타순은 유지', () => {
  for (const bad of [undefined, 'x', []])
    expect(parseLineup(ctx)({ ...answer, plan: bad })).toEqual({ ...answer, plan: null })
})
test('lineupSchema: 선발 후보가 없으면 빈 enum을 만들지 않는다', () => {
  expect(JSON.stringify(lineupSchema(ctx))).toContain('"enum":["s1","s2"]')
  expect(JSON.stringify(lineupSchema({ ...ctx, starters: [] }))).not.toContain('"enum":[]')
})

test('parseFront: trade는 canTrade일 때만 받는다', () => {
  expect(parseFront('AA', true)({ move: 'trade', line: 'a' })).toEqual({ move: 'trade', line: 'a' })
  expect(parseFront('AA', false)({ move: 'trade', line: 'a' })).toBeNull()
})

test('parseNegotiation: 모르는 action·정수 아님·0 이하를 거부한다', () => {
  const ok = { action: 'counter', salaryK: 800, years: 2, line: 'L' }
  expect(parseNegotiation(ok)).toEqual(ok)
  for (const bad of [{ action: 'sign' }, { ...ok, action: 'sign' }, { ...ok, salaryK: 1.5 }, { ...ok, salaryK: 0 }, { ...ok, years: 0 }, null])
    expect(parseNegotiation(bad)).toBeNull()
})

test('parseTalk: 빈 대사·비문자열은 null', () => {
  expect(parseTalk({ line: ' 그래 ' })).toEqual({ line: '그래' })
  expect(parseTalk({ line: '' })).toBeNull(); expect(parseTalk({ line: 1 })).toBeNull(); expect(parseTalk('그래')).toBeNull()
})

test('cleanLine: 태그·마크다운 조각이 섞인 깨진 대사는 버린다', () => {
  for (const bad of ['로드 라슨은 오늘의 무 *</line>', '<line>좋았어</line>', '좋았어"}', '**최고**였어', '```json', '좋\uFFFD았어']) expect(cleanLine(bad), bad).toBeNull()
  expect(cleanLine('5타수 3안타! "오늘은 최고였다" (3-2 승)')).toBe('5타수 3안타! "오늘은 최고였다" (3-2 승)')
})
