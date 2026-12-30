import { expect, test } from 'vitest'
import { canStep, pitchPlan, pitchProblem, pitchProf, posPlan, posProblem, posSkillOf } from '../../src/career/allocation'
import { mySkillFor } from '../../src/career/generate'

test('포지션 기본 배분: 예산 5·8·12, 다른 묶음은 한 등급 아래', () => {
  expect(mySkillFor('SS', [])!.SS).toBe(80)
  expect(mySkillFor('SS', ['2B'])).toMatchObject({ SS: 70, '2B': 70 })
  expect(mySkillFor('SS', ['2B', 'LF'])).toMatchObject({ SS: 70, '2B': 70, LF: 60 })
})

test('포지션 배분 규칙: 남거나 넘치면 안 되고 주 포지션이 가장 높다', () => {
  const at = (points: Record<string, number>) => posProblem(['SS', '2B'], posPlan(['SS', '2B'], 'balanced', points))
  expect(at({ SS: 5, '2B': 3 })).toBeNull()
  expect(at({ SS: 3, '2B': 5 })).not.toBeNull()
  expect(at({ SS: 4, '2B': 3 })).not.toBeNull()
})

test('＋/－: 주 포지션을 넘지 못하고, 추가 포인트까지 상한이면 더 못 올린다', () => {
  const plan = posPlan(['SS', '2B', 'LF'], 'balanced', { SS: 4, '2B': 3, LF: 4 }, 'SS')
  expect([canStep(plan, 'LF', 1, 'SS'), canStep(plan, '2B', 1, 'SS'), canStep(plan, 'SS', -1, 'SS'), canStep(plan, 'SS', 1, 'SS')]).toEqual([false, true, false, false])
})

test('스타일 추가 포인트는 붙인 자리 하나만 올린다', () => {
  const plan = posPlan(['SS', '2B'], 'defender', undefined, '2B')
  expect([posSkillOf('SS', plan, 'SS'), posSkillOf('SS', plan, '2B')]).toEqual([70, 80])
})

test('구종 배분: 주무기·포심은 고정, 나머지는 개수에 따른 예산', () => {
  const plan = pitchPlan(['four', 'slider', 'curve', 'change'], 'breaking')
  expect(pitchProblem(plan)).toBeNull()
  expect(pitchProf(plan, ['four', 'slider', 'curve', 'change'])).toEqual({ four: 75, slider: 80, curve: 50, change: 50 })
})
