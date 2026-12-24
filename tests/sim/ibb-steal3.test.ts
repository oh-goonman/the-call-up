import { expect, test } from 'vitest'
import { simulateGame, type BattingLine } from '../../src/sim/game'
import { createRng } from '../../src/sim/rng'
import { indoor, makeSide } from './fixtures'

/** 팀당 경기마다의 평균 */
function rates(exhibition = false) {
  const sum: Partial<Record<keyof BattingLine, number>> = {}, N = 2000
  for (let i = 0; i < N; i++) {
    const g = simulateGame({ home: makeSide(createRng(i * 2 + 1), 'H', { bench: 4, bullpen: 8 }), away: makeSide(createRng(i * 2 + 2), 'A', { bench: 4, bullpen: 8 }), weather: indoor, postseason: false, exhibition }, createRng(i + 9))
    for (const l of Object.values(g.batting)) for (const k of ['sb', 'cs', 'ibb', 'sb3', 'bb'] as const) sum[k] = (sum[k] ?? 0) + (l[k] ?? 0)
  }
  return (k: keyof BattingLine) => (sum[k] ?? 0) / N / 2
}

test('고의4구: 드물게 나오고 볼넷에 포함된다. 시범경기에는 없다', () => {
  const r = rates()
  expect(r('ibb')).toBeGreaterThan(0.04); expect(r('ibb')).toBeLessThan(0.2) // 실제는 팀당 경기마다 0.1개쯤
  expect(r('bb')).toBeGreaterThan(r('ibb'))
  expect(rates(true)('ibb')).toBe(0)
}, 60000)

test('3루 도루: 전체 도루의 10% 안팎이고 도루 총량은 줄인 값에 맞는다', () => {
  const r = rates()
  expect(r('sb3') / r('sb')).toBeGreaterThan(0.06); expect(r('sb3') / r('sb')).toBeLessThan(0.15)
  expect(r('sb')).toBeGreaterThan(0.42); expect(r('sb')).toBeLessThan(0.52) // 도루 시도 빈도를 20% 줄인 뒤 0.47(그 전 0.56, 처음 0.62)
}, 60000)
