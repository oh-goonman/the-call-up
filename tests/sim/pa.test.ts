import { createRng } from '../../src/sim/rng'
import { generatePlayer } from '../../src/career/generate'
import type { BatterStyles, Player } from '../../src/sim/types'
import { resolvePa, type PaContext, type PaResult } from '../../src/sim/pa'

const avgBatter = (s: Partial<BatterStyles> = {}): Player => ({ ...generatePlayer(createRng(9), { level: 'MLB', position: '1B', mean: 50 }),
  bat: { contact: 50, power: 50, eye: 50, speed: 50, fielding: 50, arm: 50 },
  batStyles: { s1: 'allround', s2: 'firstPitch', s3: 'calm', ...s } as BatterStyles })
const avgPitcher = (): Player => ({ ...generatePlayer(createRng(8), { level: 'MLB', position: 'P', mean: 50 }),
  pitch: { velocity: 50, stuff: 50, movement: 50, control: 50, command: 50, stamina: 50 },
  pitchStyles: { s1: 'funky', s2: 'cat', s3: 'calculated' } }) // 2축이 타자의 초구공략과 상쇄. 1축은 경기 보정이 거의 없는 스타일
const ctx = (b: Player, p: Player): PaContext => ({ batter: b, pitcher: p, defenseFielding: 50,
  weather: { tempC: 22, windOut: 0, rain: false, indoor: true }, clutch: false, timesFaced: 1, guessTarget: null, postseason: false })
const run = (c: PaContext, n = 20000, seed = 1) => { const r = createRng(seed); return Array.from({ length: n }, () => resolvePa(c, r)) }
const rate = (rs: PaResult[], f: (x: PaResult) => boolean) => rs.filter(f).length / rs.length

test('같은 시드 같은 결과', () => {
  expect(run(ctx(avgBatter(), avgPitcher()), 200, 5)).toEqual(run(ctx(avgBatter(), avgPitcher()), 200, 5))
})
test('평균 대 평균의 삼진율은 리그 평균 근처', () => {
  const k = rate(run(ctx(avgBatter(), avgPitcher())), x => x.outcome === 'K')
  expect(k).toBeGreaterThan(0.18); expect(k).toBeLessThan(0.26)
})
test('컨택이 높으면 삼진이 줄고, 구위가 높으면 삼진이 는다', () => {
  const hiC = avgBatter(); hiC.bat = { ...hiC.bat, contact: 80 }
  const hiS = avgPitcher(); hiS.pitch = { ...hiS.pitch!, stuff: 80 }
  const base = rate(run(ctx(avgBatter(), avgPitcher())), x => x.outcome === 'K')
  expect(rate(run(ctx(hiC, avgPitcher())), x => x.outcome === 'K')).toBeLessThan(base)
  expect(rate(run(ctx(avgBatter(), hiS)), x => x.outcome === 'K')).toBeGreaterThan(base)
})
test('실내가 아니면 더울수록 홈런이 많다', () => {
  const hot = { ...ctx(avgBatter(), avgPitcher()), weather: { tempC: 35, windOut: 1, rain: false, indoor: false } }
  const cold = { ...ctx(avgBatter(), avgPitcher()), weather: { tempC: 5, windOut: -1, rain: false, indoor: false } }
  expect(rate(run(hot), x => x.outcome === 'HR')).toBeGreaterThan(rate(run(cold), x => x.outcome === 'HR'))
})
test('투구 수 평균은 3.6~4.2', () => {
  const rs = run(ctx(avgBatter(), avgPitcher()))
  const m = rs.reduce((s, x) => s + x.pitches, 0) / rs.length
  expect(m).toBeGreaterThan(3.6); expect(m).toBeLessThan(4.2)
})
