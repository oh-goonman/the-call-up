import { BENCH, pinchScore } from '../../src/sim/bench'
import { simulateGame } from '../../src/sim/game'
import { createRng } from '../../src/sim/rng'
import { indoor, makeSide } from './fixtures'

const who = (bats: 'L' | 'R' | 'S', over: Partial<Record<'contact' | 'power' | 'eye', number>>) => {
  const p = makeSide(createRng(5), 'LAD').lineup[0].player
  return { ...p, id: `t-${bats}`, bats, bat: { ...p.bat, contact: 50, power: 50, eye: 50, ...over } }
}
const pitcher = (throws: 'L' | 'R') => ({ ...makeSide(createRng(6), 'SF').startingPitcher, throws })

test('현대는 눈을 보고, 전통은 눈을 보지 않는다', () => {
  const walker = who('S', { eye: 80 }), plain = who('S', {})
  expect(pinchScore('analytic', walker, pitcher('R'))).toBeGreaterThan(pinchScore('analytic', plain, pitcher('R')))
  expect(pinchScore('classic', walker, pitcher('R'))).toBe(pinchScore('classic', plain, pitcher('R')))
})

test('좌우 상성은 80~00년대와 현대에만 반영되고, 현대가 더 크다', () => {
  const l = who('L', {}), vsL = pitcher('L'), vsR = pitcher('R')
  expect(pinchScore('classic', l, vsL)).toBe(pinchScore('classic', l, vsR))
  const gap = (e: 'specialist' | 'analytic') => pinchScore(e, l, vsR) - pinchScore(e, l, vsL)
  expect(gap('specialist')).toBeGreaterThan(0); expect(gap('analytic')).toBeGreaterThan(gap('specialist'))
})

test('전통은 수비 못 하는 대타를 내지 않고 현대는 6회부터 허용한다', () => {
  expect(BENCH.classic.noDefense).toBe(0); expect(BENCH.analytic.noDefense).toBe(6); expect(BENCH.analytic.from).toBeLessThan(BENCH.classic.from)
})

test('같은 두 팀이라도 현대 성향이 전통 성향보다 벤치를 더 쓰고, 경기는 정상으로 끝난다', () => {
  const run = (era: 'classic' | 'analytic') => {
    const rng = createRng(77); let ph = 0
    for (let i = 0; i < 300; i++) {
      const a = makeSide(createRng(1), 'LAD'), b = makeSide(createRng(2), 'SF')
      a.plan = { ...a.plan, benchEra: era }; b.plan = { ...b.plan, benchEra: era }
      const g = simulateGame({ home: a, away: b, weather: indoor, postseason: false }, rng)
      for (const x of Object.values(g.batting)) ph += x.ph
      expect(Number.isFinite(g.homeRuns + g.awayRuns)).toBe(true)
    }
    return ph
  }
  expect(run('analytic')).toBeGreaterThan(0); expect(run('analytic')).toBeGreaterThanOrEqual(run('classic'))
})
