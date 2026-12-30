import { expect, test } from 'vitest'
import { mySkillFor } from '../../src/career/generate'
import { aimAsChosen } from '../../src/career/goal'
import { setGoal } from '../../src/career/positions'
import type { World } from '../../src/career/world'
import type { FieldPosition } from '../../src/sim/types'

const world = (extras: FieldPosition[]) => ({
  me: { playerId: 'me' }, players: { me: { id: 'me', position: 'SS', posSkill: mySkillFor('SS', extras) } }, status: { me: { practice: [] } },
} as never as World)
const practice = (w: World) => w.status.me.practice

test('새 연습 자리는 아직 없는 묶음부터, 그다음 주 포지션에서 가까운 순이다', () => {
  const only = world([]), infield = world(['2B'])
  setGoal(only, 'utility')
  setGoal(infield, 'utility')
  expect([practice(only), practice(infield)]).toEqual([['CF', '2B'], ['CF', '3B']])
})

test('고른 포지션이 지망 그대로면 고른 자리만 연습한다', () => {
  const w = world(['2B', 'CF'])
  expect([aimAsChosen(w, 'utility'), aimAsChosen(world(['2B']), 'utility'), aimAsChosen(world(['2B']), 'keystone')]).toEqual([true, false, true])
  const left = { me: { playerId: 'me' }, players: { me: { id: 'me', position: 'LF', posSkill: mySkillFor('LF', []) } }, status: { me: { practice: [] } } } as never as World
  expect(aimAsChosen(left, 'cornerOF')).toBe(false)
  setGoal(w, 'utility', true)
  expect(practice(w)).toEqual(['CF'])
})
