import { expect, test } from 'vitest'
import { mySkillFor } from '../../src/career/generate'
import { aimAsChosen, chooseGoal, nextGoal } from '../../src/career/goal'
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
  expect([aimAsChosen(w, 'centerline'), aimAsChosen(world(['2B']), 'utility'), aimAsChosen(world(['2B']), 'keystone')]).toEqual([true, false, true])
  const left = { me: { playerId: 'me' }, players: { me: { id: 'me', position: 'LF', posSkill: mySkillFor('LF', []) } }, status: { me: { practice: [] } } } as never as World
  expect(aimAsChosen(left, 'cornerOF')).toBe(false)
  setGoal(w, 'centerline', true)
  expect(practice(w)).toEqual(['CF'])
})

test('키스톤·중견수는 발과 수비가 좋으면 센터라인 유틸리티로 넓힌다', () => {
  const w = (speed: number) => ({ me: { playerId: 'me', level: 'MLB' }, players: { me: { bat: { speed, fielding: 100 } } } } as never as World)
  expect([nextGoal(w(100), 'keystone'), nextGoal(w(100), 'CF'), nextGoal(w(0), 'keystone'), nextGoal(w(0), 'CF'), nextGoal(w(0), 'centerline')])
    .toEqual(['centerline', 'centerline', 'infield', 'outfield', 'utility'])
})

test('첫 목표를 넓게 잡을 때도 같은 기준으로 센터라인 유틸리티를 고른다', () => {
  const pick = (position: FieldPosition, age: number, speed: number) => chooseGoal({ me: { playerId: 'me', level: 'MLB' },
    players: { me: { position, age, bat: { contact: 1, power: 1, eye: 1, arm: 1, speed, fielding: 100 } } } } as never as World)
  expect([pick('CF', 25, 100), pick('CF', 25, 1), pick('SS', 31, 100), pick('SS', 31, 1)]).toEqual(['centerline', 'outfield', 'centerline', 'infield'])
})
