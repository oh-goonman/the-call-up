import { expect, test } from 'vitest'
import { generatePlayer } from '../../src/career/generate'
import { simulateGame, type GameResult, type TeamGameSide } from '../../src/sim/game'
import { resolvePa, type PaContext, type PaResult } from '../../src/sim/pa'
import { createRng } from '../../src/sim/rng'
import { BATTER_STYLES, PITCHER_STYLES } from '../../src/sim/styles'
import type { BatterStyles, PitcherStyles, Player } from '../../src/sim/types'
import { indoor, makeSide } from './fixtures'

type Bat5 = BatterStyles['s5']
type Pit5 = PitcherStyles['s5']

const batter = (): Player => ({ ...generatePlayer(createRng(9), { level: 'MLB', position: '1B', mean: 50 }),
  bat: { contact: 50, power: 50, eye: 50, speed: 50, fielding: 50, arm: 50 }, batStyles: { s1: 'gap', s2: 'firstPitch', s3: 'calm' } })
const pitcher = (s5?: Pit5): Player => ({ ...generatePlayer(createRng(8), { level: 'MLB', position: 'P', mean: 50 }),
  pitch: { velocity: 50, stuff: 50, movement: 50, control: 50, command: 50, stamina: 50 }, pitchStyles: { s1: 'command', s2: 'cat', s3: 'calculated', s5 } })
const pas = (s5: Pit5, o: Partial<PaContext> = {}) => {
  const r = createRng(1), c: PaContext = { batter: batter(), pitcher: pitcher(s5), defenseFielding: 50, weather: indoor, clutch: false, timesFaced: 1, guessTarget: null, postseason: false, ...o }
  return Array.from({ length: 40000 }, () => resolvePa(c, r))
}
const rate = (rs: PaResult[], f: (x: PaResult) => boolean) => rs.filter(f).length / rs.length
const k = (x: PaResult) => x.outcome === 'K'
const solid = (x: PaResult) => x.quality === 'hard' || x.quality === 'barrel'

test('결정구마다 타석 확률이 달라진다', () => {
  const base = pas(undefined), fast = pas('fastball'), brk = pas('breaking'), off = pas('offspeed')
  expect(rate(fast, k)).toBeGreaterThan(rate(base, k))
  expect(rate(fast, x => x.outcome === 'HR')).toBeGreaterThan(rate(base, x => x.outcome === 'HR'))
  expect(rate(brk, x => x.outcome === 'BB')).toBeGreaterThan(rate(base, x => x.outcome === 'BB'))
  expect(rate(pas('breaking', { clutch: true }), k)).toBeGreaterThan(rate(pas(undefined, { clutch: true }), k))
  expect(rate(off, k)).toBeLessThan(rate(base, k))
  expect(rate(pas('offspeed', { timesFaced: 3 }), solid)).toBeLessThan(rate(off, solid))
})
test('작전수행은 도루·진루를 바꾸지 않고, 브레이킹볼은 부상 위험이 있다', () => {
  expect(BATTER_STYLES.s2.speed.pa).not.toHaveProperty('steal')
  expect(BATTER_STYLES.s2.speed.pa).not.toHaveProperty('advance')
  expect(PITCHER_STYLES.s5.breaking.injury).toBe(1.15)
})

const withS5 = (side: TeamGameSide, s5: Bat5): TeamGameSide => {
  const set = (p: Player): Player => ({ ...p, batStyles: { ...p.batStyles, s5 }, pitchStyles: p.pitchStyles && { ...p.pitchStyles, s5: undefined } })
  return { ...side, lineup: side.lineup.map(s => ({ ...s, player: set(s.player) })), bench: side.bench.map(set), bullpen: side.bullpen.map(set), startingPitcher: set(side.startingPitcher) }
}
/** away에만 s5를 주고 games경기 */
const play = (away5: Bat5, games = 600, home5: Bat5 = undefined): { g: GameResult; home: TeamGameSide; away: TeamGameSide }[] => {
  const gen = createRng(3), home = withS5(makeSide(gen, 'h', { mean: 50 }), home5), away = withS5(makeSide(gen, 'a', { mean: 50 }), away5), r = createRng(5)
  return Array.from({ length: games }, () => ({ g: simulateGame({ home, away, weather: indoor, postseason: false }, r), home, away }))
}
const total = (ps: ReturnType<typeof play>, team: 'home' | 'away', f: (l: GameResult['batting'][string]) => number) =>
  ps.reduce((sum, x) => {
    const ids = new Set([...x[team].lineup.map(s => s.player.id), ...x[team].bench.map(p => p.id)])
    return sum + Object.entries(x.g.batting).reduce((a, [id, l]) => a + (ids.has(id) ? f(l) : 0), 0)
  }, 0)

test('보정이 없으면 balanced와 결과가 같고 호수비가 없다', () => {
  const a = play(undefined, 50).map(x => x.g), b = play('balanced', 50, 'balanced').map(x => x.g)
  expect(b).toEqual(a)
  expect(a.every(g => g.great.length === 0)).toBe(true)
})
test('도박형 수비: 상대 안타는 줄고, 빠진 타구는 장타가 된다', () => {
  const base = play(undefined), risky = play(undefined, 600, 'gamble') // home이 수비하고 away가 친다
  const hits = (ps: typeof base) => total(ps, 'away', l => l.h), long = (ps: typeof base) => total(ps, 'away', l => l.d + l.t) / hits(ps)
  expect(hits(risky)).toBeLessThan(hits(base))
  expect(long(risky)).toBeGreaterThan(long(base))
  expect(risky.some(x => x.g.great.length > 0)).toBe(true)
})
test('안정형 수비: 상대 장타 비율이 내려간다', () => {
  const base = play(undefined), safe = play(undefined, 600, 'steady')
  const long = (ps: typeof base) => total(ps, 'away', l => l.d + l.t) / total(ps, 'away', l => l.h)
  expect(long(safe)).toBeLessThan(long(base))
})
test('도박형은 도루를 더, 안정형은 덜 시도한다', () => {
  const tries = (s5: Bat5) => total(play(s5), 'away', l => l.sb + l.cs)
  expect(tries('gamble')).toBeGreaterThan(tries(undefined))
  expect(tries('steady')).toBeLessThan(tries(undefined))
})
test('주루사가 있어도 아웃 수와 득점이 맞는다', () => {
  for (const { g } of play('gamble', 400, 'gamble')) {
    const outs = Object.values(g.pitching).reduce((a, l) => a + l.outs, 0)
    expect(outs).toBeGreaterThanOrEqual((g.innings * 2 - 1) * 3)
    expect(outs).toBeLessThanOrEqual(g.innings * 6)
    expect(Object.values(g.batting).reduce((a, l) => a + l.r, 0)).toBe(g.homeRuns + g.awayRuns)
    expect(Object.values(g.pitching).reduce((a, l) => a + l.h, 0)).toBe(Object.values(g.batting).reduce((a, l) => a + l.h, 0))
  }
})
