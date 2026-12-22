import { MIN_TENURE, nextStyle, shiftFronts, type ShiftMetrics } from '../../src/career/front-shift'
import { expectedPcts } from '../../src/career/manager-review'
import { frontOf, type FrontStyle } from '../../src/career/staff'
import { TEAMS } from '../../src/data/teams'
import { newWorld } from './fixtures'

const calm: ShiftMetrics = { coreAge: 29, expect: 0.48, pct: 0.48, playoff: false, payRatio: 0.9, payDrop: 0, young: 2, farm: 5, reliance: 0.2, lows: 0, misses: 0, tenure: 10 }
const seq = (...v: number[]) => { let i = 0; return { next: () => v[Math.min(i++, v.length - 1)] } as never }
const STYLES: FrontStyle[] = ['winNow', 'rebuild', 'develop', 'data', 'traditional', 'bigMarket', 'smallMarket']

test('바뀐 지 3시즌이 안 됐으면 바뀌지 않는다', () => {
  for (const s of STYLES) expect(nextStyle(s, { ...calm, tenure: MIN_TENURE - 1, misses: 3, coreAge: 32, payRatio: 1.2 }, 'mid', seq(0))).toBeNull()
})

test('조건이 없고 운이 나쁘면 바뀌지 않고, 조건이 맞고 운이 좋으면 주 경로로 간다', () => {
  for (const s of STYLES) expect(nextStyle(s, calm, 'mid', seq(0.99))).toBeNull()
  const hot: ShiftMetrics = { ...calm, misses: 3, coreAge: 32, payRatio: 1.1 } // 윈나우: 우승 도전 실패·노쇠·고액 부담
  expect(['develop', 'data']).toContain(nextStyle('winNow', hot, 'mid', seq(0, 0.1, 0)))
  expect(nextStyle('winNow', hot, 'mid', seq(0, 0.9, 0))).toBe('rebuild') // 보조 경로
})

test('표에 없는 경로로는 가지 않는다(중간 시장의 윈나우는 빅마켓이 되지 않는다)', () => {
  const hot: ShiftMetrics = { ...calm, misses: 3, coreAge: 32, payRatio: 1.1 }
  for (let k = 0; k < 40; k++) { const r = k / 40; for (const to of [nextStyle('winNow', hot, 'mid', seq(0, r, r)), nextStyle('rebuild', { ...calm, young: 5, expect: 0.55, pct: 0.55 }, 'mid', seq(0, r, r))]) expect(['bigMarket', 'smallMarket', 'traditional']).not.toContain(to) }
})

test('큰 시장은 돈을 쓸 때, 작은 시장은 아낄 때 시장형으로 돌아온다', () => {
  expect(nextStyle('winNow', { ...calm, payRatio: 1 }, 'big', seq(0))).toBe('bigMarket')
  expect(nextStyle('winNow', { ...calm, payRatio: 0.7 }, 'big', seq(0.9))).toBeNull()
  expect(nextStyle('develop', { ...calm, payRatio: 0.8 }, 'small', seq(0))).toBe('smallMarket')
  expect(nextStyle('winNow', { ...calm, payRatio: 1 }, 'mid', seq(0.99))).toBeNull()
})

test('데이터형은 팀 상황을 보고 고르고, 전통형으로 가는 길은 아주 좁다', () => {
  expect(nextStyle('data', { ...calm, expect: 0.55, pct: 0.56 }, 'mid', seq(0.01, 0.5))).toBe('winNow')
  expect(nextStyle('data', { ...calm, coreAge: 32 }, 'mid', seq(0.01, 0.5))).toBe('rebuild')
  expect(nextStyle('data', calm, 'mid', seq(0.01, 0.5))).toBe('develop')
  expect(nextStyle('data', calm, 'mid', seq(0.01, 0.01))).toBe('traditional')
})

test('시즌이 끝나면 구단마다 연속 기록이 갱신되고, 같은 월드에서는 같은 결과가 나온다', () => {
  const run = () => { const w = newWorld(1); for (const t of TEAMS) Object.assign(w.standings[`${t.id}:MLB`], { w: 60, l: 100 }); const c = shiftFronts(w, new Set(), expectedPcts(w)); return { c, lows: TEAMS.map(t => frontOf(w, t.id).lows) } }
  const a = run(), b = run()
  expect(a).toEqual(b); expect(a.lows.every(x => x === 1 || x === 0)).toBe(true)
})
