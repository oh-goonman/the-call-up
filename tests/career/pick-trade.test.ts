import { expect, test } from 'vitest'
import { draftSequence, nextDraftYear, pickKey } from '../../src/career/draft'
import { newWorld } from './fixtures'

const offseason = (seed = 1) => { const w = newWorld(seed); w.phase = 'offseason'; w.offseasonWeek = 4; return w }

// 지명권 트레이드는 없앴지만 예전 저장에서 이미 넘어간 지명권은 그대로 둔다
test('트레이드된 지명권은 가진 팀 이름으로 지명 순서에 들어간다', () => {
  const w = offseason(), [a, b] = [w.draftOrder[0], w.draftOrder[5]]
  w.year = nextDraftYear(w); w.phase = 'season'
  const base = draftSequence(w)
  w.pickOwners = { [pickKey(w.year, 1, a)]: b, [pickKey(w.year, 3, b)]: a }
  const seq = draftSequence(w)
  expect(seq.filter((t, i) => t !== base[i])).toHaveLength(2)
  expect(seq.length).toBe(base.length)
  expect(seq[0]).toBe(b) // 가장 앞 1라운드 지명권이 b에게
})
