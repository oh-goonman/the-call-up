import { cleanLine, parseCoach, parseFront, parseMedia, parseMedical, parsePosition , parseNegotiation } from '../../src/npc/schemas'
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

import { parseLineup } from '../../src/npc/schemas'
test('parseLineup: 순열만 통과 — 중복·누락·낯선 id·길이 불일치는 null', () => {
  const ids = ['a', 'b', 'c']
  expect(parseLineup(ids)({ order: ['c', 'a', 'b'], line: 'x' })).toEqual({ order: ['c', 'a', 'b'], line: 'x' })
  expect(parseLineup(ids)({ order: ['a', 'a', 'b'], line: 'x' })).toBeNull()
  expect(parseLineup(ids)({ order: ['a', 'b'], line: 'x' })).toBeNull()
  expect(parseLineup(ids)({ order: ['a', 'b', 'z'], line: 'x' })).toBeNull()
  expect(parseLineup(ids)({ order: ['a', 'b', 3], line: 'x' })).toBeNull()
  expect(parseLineup(ids)({ order: 'abc' })).toBeNull()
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
