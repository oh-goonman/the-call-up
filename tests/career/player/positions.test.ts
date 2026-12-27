import { positionCandidates, requestPosition } from '../../../src/career/positions'
import { newWorld, pitcherInput } from '../../support/career'

test('(RF5) 투수는 후보가 없고 requestPosition도 거부되며 상태가 그대로다', () => {
  const w = newWorld(1, pitcherInput); w.phase = 'offseason'
  const before = JSON.stringify(w.players)
  expect(positionCandidates(w, w.me.playerId)).toEqual([])
  expect(requestPosition(w, w.me.playerId, 'change', 'LF').ok).toBe(false)
  expect(requestPosition(w, w.me.playerId, 'expand', 'LF').reason).toContain('투수')
  expect(JSON.stringify(w.players)).toBe(before)
})
