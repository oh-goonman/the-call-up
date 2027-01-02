import { expect, test } from 'vitest'
import { playDay } from '../../src/career/day'
import { enterLevel, levelStats } from '../../src/career/level-stats'
import { createWorld } from '../../src/career/world'
import { hitterInput } from '../support/career'

test('판정 기록은 시즌 기록에 쌓이고 레벨을 옮기면 나뉜다. 없는 예전 기록도 그대로 읽는다', () => {
  const w = createWorld({ seed: 3, me: hitterInput })
  for (let i = 0; i < 12; i++) playDay(w)
  const [id, s] = Object.entries(w.stats).find(([, x]) => x.calls && x.calls.zs > 0)!
  const before = { ...s.calls! }
  enterLevel(w, id, 'ROK')
  enterLevel(w, id, 'A')
  const total = levelStats(w, id).reduce((a, r) => a + (r.stat.calls?.zs ?? 0), 0)
  expect(total).toBe(before.zs)
  expect(s.calls).toEqual(before)
  delete s.calls
  expect(() => levelStats(w, id)).not.toThrow()
})
