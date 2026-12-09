import { createRng } from '../../src/sim/rng'
import { generatePlayer } from '../../src/career/generate'
import { simulateGame, advanceOnGroundOut } from '../../src/sim/game'
import { makeSide, indoor } from './fixtures'

const r0 = createRng(99)
const [a, b, c] = [0, 1, 2].map(() => generatePlayer(r0, { level: 'MLB', position: 'SS' }))

test('땅볼 아웃: 1루 주자는 밀려서 2루로 간다', () => {
  const res = advanceOnGroundOut([a, null, null], createRng(1), () => 0)
  expect(res.bases).toEqual([null, a, null]); expect(res.scored).toEqual([])
})
test('땅볼 아웃: 만루면 모두 한 베이스씩 밀리고 3루 주자는 득점', () => {
  const res = advanceOnGroundOut([a, b, c], createRng(1), () => 0)
  expect(res.bases).toEqual([null, a, b]); expect(res.scored).toEqual([c])
})
test('땅볼 아웃: 밀리지 않는 3루 주자는 확률로만 득점', () => {
  const stay = advanceOnGroundOut([null, null, c], createRng(1), () => 0)
  expect(stay.bases).toEqual([null, null, c])
  const go = advanceOnGroundOut([null, null, c], createRng(1), () => 1)
  expect(go.scored).toEqual([c])
})
test('끝내기: 홈런이 아니면 결승점 1점 차로 끝난다', () => {
  const r = createRng(21)
  let walkOffs = 0
  for (let i = 0; i < 1500; i++) {
    const g = simulateGame({ home: makeSide(r, 'LAD'), away: makeSide(r, 'SF'), weather: indoor, postseason: false }, r)
    if (g.walkOff === 'other') { walkOffs++; expect(g.homeRuns - g.awayRuns).toBe(1) }
    if (g.walkOff === 'HR') { const m = g.homeRuns - g.awayRuns; expect(m).toBeGreaterThanOrEqual(1); expect(m).toBeLessThanOrEqual(4) }
  }
  expect(walkOffs).toBeGreaterThan(0)
})
test('마무리는 세이브 상황 9회에 등판한다', () => {
  const r = createRng(22)
  let saveSpots = 0, closerIn = 0
  for (let i = 0; i < 600; i++) {
    const home = makeSide(r, 'LAD')
    const g = simulateGame({ home, away: makeSide(r, 'SF'), weather: indoor, postseason: false }, r)
    const m = g.homeRuns - g.awayRuns
    if (g.innings === 9 && m >= 1 && m <= 3 && !g.walkOff) { saveSpots++; if (g.pitching[home.plan.closerId!]) closerIn++ }
  }
  expect(saveSpots).toBeGreaterThan(30)
  expect(closerIn / saveSpots).toBeGreaterThan(0.6)
})
