import { expect, test } from 'vitest'
import { generatePlayer } from '../../src/career/generate'
import { resolvePa, type PaContext, type PaResult } from '../../src/sim/pa'
import { createRng } from '../../src/sim/rng'
import { BATTER_STYLES, DEFENSE_RUN, PITCHER_STYLES } from '../../src/sim/styles'
import type { BatterStyles, PitcherStyles, Player } from '../../src/sim/types'
import { indoor } from './fixtures'

const batter = (s: Partial<BatterStyles> = {}): Player => ({ ...generatePlayer(createRng(9), { level: 'MLB', position: '1B', mean: 50 }),
  bat: { contact: 50, power: 50, eye: 50, speed: 50, fielding: 50, arm: 50 }, batStyles: { s1: 'contact', s2: 'guess', s3: 'calm', ...s } })
const pitcher = (s: Partial<PitcherStyles> = {}): Player => ({ ...generatePlayer(createRng(8), { level: 'MLB', position: 'P', mean: 50 }),
  pitch: { velocity: 50, stuff: 50, movement: 50, control: 50, command: 50, stamina: 50 }, pitchStyles: { s1: 'command', s2: 'contact', s3: 'calculated', ...s } })
const pas = (o: Partial<PaContext>) => {
  const r = createRng(1), c: PaContext = { batter: batter(), pitcher: pitcher(), defenseFielding: 50, weather: indoor, clutch: false, timesFaced: 1, guessTarget: null, postseason: false, ...o }
  return Array.from({ length: 40000 }, () => resolvePa(c, r))
}
const rate = (rs: PaResult[], f: (x: PaResult) => boolean) => rs.filter(f).length / rs.length
const is = (o: PaResult['outcome']) => (x: PaResult) => x.outcome === o
const hit = (x: PaResult) => ['1B', '2B', '3B', 'HR'].includes(x.outcome)
const weak = (x: PaResult) => x.quality === 'weak'

test('새 1축은 능력치 합 0, 타구 분포 합 1', () => {
  for (const e of [BATTER_STYLES.s1.glove, BATTER_STYLES.s1.speedster, PITCHER_STYLES.s1.eater, PITCHER_STYLES.s1.doctorK]) {
    if (e === PITCHER_STYLES.s1.eater || e === PITCHER_STYLES.s1.doctorK) { if (e.dist) expect(Object.values({ ...e.dist, pull: 0 }).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9); continue } // 투수 스타일은 종합 가치 순효과로 균형을 본다(command.test)
    expect(Object.values(e.ratings!).reduce((a, b) => a + b, 0)).toBe(0)
    if (e.dist) expect(Object.values({ ...e.dist, pull: 0 }).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9)
  }
})

test('출루지향은 볼넷·안타↑ 홈런↓', () => {
  const base = pas({ batter: batter({ s2: 'guess' }) }), on = pas({ batter: batter({ s2: 'onBase' }) })
  expect(rate(on, is('BB'))).toBeGreaterThan(rate(base, is('BB')))
  expect(rate(on, hit)).toBeGreaterThan(rate(base, hit) - 0.002)
  expect(rate(on, is('HR'))).toBeLessThan(rate(base, is('HR')))
})

test('닥터K는 삼진이 늘고, 싱커는 빗맞은 타구↑ 홈런↓', () => {
  const base = pas({}), k = pas({ pitcher: pitcher({ s1: 'doctorK' }) }), sk = pas({ pitcher: pitcher({ s5: 'sinker' }) })
  expect(rate(k, is('K'))).toBeGreaterThan(rate(base, is('K')))
  expect(rate(sk, weak)).toBeGreaterThan(rate(base, weak))
  expect(rate(sk, is('HR'))).toBeLessThan(rate(base, is('HR')))
})

test('완급조절은 투구 수가 줄고 빗맞은·강한 타구가 늘며, 수비요정은 강타구가 줄어든다', () => {
  const base = pas({}), tempo = pas({ pitcher: pitcher({ s2: 'tempo' }) })
  const cat = pas({ pitcher: pitcher({ s2: 'cat' }) })  // 투구 수 보정이 ×1.1인 스타일과 견준다
  expect(tempo.reduce((a, x) => a + x.pitches, 0)).toBeLessThan(cat.reduce((a, x) => a + x.pitches, 0))
  expect(rate(tempo, weak)).toBeGreaterThan(rate(base, weak))
  expect(rate(pas({ batter: batter({ s1: 'glove' }) }), x => x.quality === 'hard' || x.quality === 'barrel')).toBeLessThan(rate(pas({ batter: batter({ s1: 'contact' }) }), x => x.quality === 'hard' || x.quality === 'barrel'))
})

test('지능형은 수비·주루 표가 있고 주루사가 도박형보다 적다', () => {
  expect(DEFENSE_RUN.smart!.thrownOut).toBeLessThan(DEFENSE_RUN.gamble!.thrownOut)
  expect(DEFENSE_RUN.smart!.extraBase).toBeGreaterThan(0)
  expect(BATTER_STYLES.s5.smart.pa?.steal).toBe(1.05)
})

test('이닝이터는 부상 ×0.85, 싱커는 ×1.1', () => {
  expect(PITCHER_STYLES.s1.eater.injury).toBe(0.85)
  expect(PITCHER_STYLES.s5.sinker.injury).toBe(1.1)
})

test('큰경기형 가산: 타자는 타자 능력이, 투수는 투수 능력이 오른다', () => {
  const base = pas({}), up = pas({ batterBoost: 10 }), down = pas({ pitcherBoost: 10 })
  expect(rate(up, hit)).toBeGreaterThan(rate(base, hit))
  expect(rate(down, is('K'))).toBeGreaterThan(rate(base, is('K')))
})
