import { createRng } from '../../src/sim/rng'
import { generatePlayer } from '../../src/career/generate'
import type { Player } from '../../src/sim/types'
import { defaultPlan, validatePlan, type PlanRoster } from '../../src/sim/plan'

const roster: PlanRoster = { lineupIds: ['a', 'b'], benchIds: ['c', 'd'], availableRelieverIds: ['r1', 'r2', 'r3', 'r4'] }
const r0 = createRng(1)
const players = new Map<string, Player>([
  ...['a', 'b', 'c', 'd'].map(id => [id, { ...generatePlayer(r0, { level: 'MLB', position: 'SS' }), id }] as const),
  ...['r1', 'r2', 'r3', 'r4'].map(id => [id, { ...generatePlayer(r0, { level: 'MLB', position: 'P' }), id }] as const),
])
test('기본 계획은 검증을 통과한다', () => {
  expect(validatePlan(defaultPlan(roster, players), roster)).not.toBeNull()
})
test.each([
  ['범위 밖 투구 수', { starterPitchLimit: 200 }],
  ['없는 대타', { pinch: { ...defaultPlan(roster, players).pinch, hitterIds: ['zzz'] } }],
  ['마무리가 셋업과 중복', { closerId: 'r1', setupIds: ['r1'] }],
  ['잘못된 번트 방침', { buntPolicy: 'always' }],
  ['불펜 순서 중복', { bullpenOrder: ['r1', 'r1'] }],
])('거부: %s', (_, patch) => {
  expect(validatePlan({ ...defaultPlan(roster, players), ...patch }, roster)).toBeNull()
})
test('객체가 아니거나 필드가 빠지면 거부', () => {
  expect(validatePlan('plan', roster)).toBeNull()
  const { closerId, ...rest } = defaultPlan(roster, players)
  expect(validatePlan(rest, roster)).toBeNull()
})
