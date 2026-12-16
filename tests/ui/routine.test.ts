import { expect, test } from 'vitest'
import { routineKinds } from '../../src/ui/format'
import { newWorld } from '../career/fixtures'

test('지금 고른 루틴은 못 하는 상태여도 목록에 남는다', () => {
  const w = newWorld(1)
  const spec = { name: '햄스트링', severity: 'minor' as const, minDays: 5, maxDays: 10 }
  w.status[w.me.playerId].injury = { name: spec.name, daysLeft: 7, spec }
  expect(routineKinds(w, 'gameDay')).toContain(w.me.routine.gameDay.kind)
  expect(routineKinds(w, 'gameDay')).toContain('rest')
  expect(routineKinds(w, 'gameDay')).not.toContain('allround')
  expect(routineKinds(newWorld(1), 'gameDay')).toContain('allround')
})
