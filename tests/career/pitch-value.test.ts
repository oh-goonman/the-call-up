import { pitchLine, pitchValue, recordPitches, rollPitchStat } from '../../src/career/pitch-stat'
import { simulateGame } from '../../src/sim/game'
import { createRng } from '../../src/sim/rng'
import { indoor, makeSide } from '../sim/fixtures'
import { newWorld } from './fixtures'

test('구종가치: 볼카운트를 유리하게 만들면 +, 불리하게 만들면 −, 결과가 나면 그 가치', () => {
  expect(pitchValue({ b: 0, s: 0, kind: 'C' })).toBeGreaterThan(0)        // 초구 스트라이크
  expect(pitchValue({ b: 0, s: 0, kind: 'B' })).toBeLessThan(0)          // 초구 볼
  expect(pitchValue({ b: 1, s: 2, kind: 'S' })).toBeGreaterThan(pitchValue({ b: 1, s: 1, kind: 'S' })) // 삼진이 더 크다
  expect(pitchValue({ b: 3, s: 2, kind: 'B' })).toBeLessThan(0)          // 볼넷
  expect(pitchValue({ b: 1, s: 2, kind: 'F' })).toBe(0)                  // 2스트라이크 파울은 그대로
  expect(pitchValue({ b: 0, s: 0, kind: 'X', res: 'HR' })).toBeLessThan(pitchValue({ b: 0, s: 0, kind: 'X', res: '1B' }))
  expect(pitchValue({ b: 2, s: 0, kind: 'X', res: 'OUT' })).toBeGreaterThan(0)
})

test('구종가치를 구종별로 쌓고, 평균 수준 투수는 100구당 0 근처이며, 해가 바뀌면 절반만 남긴다', () => {
  const w = newWorld(1), rng = createRng(3)
  let total = 0, n = 0
  for (let i = 0; i < 60; i++) {
    const home = makeSide(rng, 'H', { mean: 50 }), away = makeSide(rng, 'A', { mean: 50 })
    w.me.playerId = home.startingPitcher.id
    const r = simulateGame({ home, away, weather: indoor, postseason: false, pitchLogFor: home.startingPitcher.id }, rng)
    recordPitches(w, r.pitchLog)
  }
  for (const s of Object.values(w.me.pitchStat!)) { total += s!.rv!; n += s!.n }
  expect(n).toBeGreaterThan(3000)
  expect(Math.abs(total / n * 100)).toBeLessThan(1.5)
  const [t, s] = Object.entries(w.me.pitchStat!)[0], before = s!.rv!
  expect(pitchLine(s!).rv100).toBeCloseTo(before / s!.n * 100, 6)
  rollPitchStat(w)
  expect((w.me.pitchStat as Record<string, { rv?: number }>)[t].rv).toBeCloseTo(before / 2, 6)
})
