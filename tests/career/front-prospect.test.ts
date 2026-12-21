import { FRONT_PROSPECT } from '../../src/career/front-prospect'
import { styleWeights } from '../../src/career/front-move'
import { teamMode } from '../../src/career/trade'
import type { FrontStyle } from '../../src/career/staff'
import { newWorld } from './fixtures'

const STYLES = Object.keys(FRONT_PROSPECT) as FrontStyle[]

test('유망주 배수는 평균 1, 보호 가산·기준 이동은 평균 0이다', () => {
  const w = styleWeights(), total = Object.values(w).reduce((a, b) => a + b, 0)
  const mean = (k: 'prospect' | 'protect' | 'lean') => STYLES.reduce((s, st) => s + FRONT_PROSPECT[st][k] * w[st], 0) / total
  expect(mean('prospect')).toBeCloseTo(1, 6); expect(mean('protect')).toBeCloseTo(0, 6); expect(mean('lean')).toBeCloseTo(0, 6)
})

test('육성·리빌딩은 유망주를 비싸게 치고 일찍 보호하며, 윈나우는 반대다', () => {
  const P = FRONT_PROSPECT
  expect(P.develop.prospect).toBeGreaterThan(P.winNow.prospect); expect(P.rebuild.protect).toBeGreaterThan(P.winNow.protect)
  expect(P.winNow.lean).toBeGreaterThan(P.rebuild.lean)
})

test('같은 승률 0.48에서 윈나우는 contend, 리빌딩은 rebuild', () => {
  const w = newWorld(1), s = w.standings['NYY:MLB']; s.w = 48; s.l = 52
  w.fronts = { NYY: { style: 'winNow', since: w.year } }; expect(teamMode(w, 'NYY')).toBe('contend')
  w.fronts.NYY = { style: 'rebuild', since: w.year }; expect(teamMode(w, 'NYY')).toBe('rebuild')
})
