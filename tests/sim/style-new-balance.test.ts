import { expect, test } from 'vitest'
import { simulateGame, type TeamGameSide } from '../../src/sim/game'
import { createRng } from '../../src/sim/rng'
import { BASE_DIST, BATTER_STYLES, PITCHER_STYLES } from '../../src/sim/styles'
import type { BatterStyles, PitcherStyles, Player } from '../../src/sim/types'
import { indoor, makeSide } from './fixtures'

// 수비·주루·체력의 가치는 타석 한 번의 기록에 안 나오므로, 한 팀 전원이 그 스타일일 때 경기당 득실차로 균형을 본다.
// 기존 1축 스타일은 평균 팀 대비 -0.28 ~ +0.15이다. 새 스타일이 그 범위를 크게 벗어나면 고르는 사람이 없거나 모두 고르게 된다
const clamp = (x: number) => Math.max(1, Math.min(99, x))
const shift = <K extends string>(cur: Record<K, number>, from: Partial<Record<K, number>>, to: Partial<Record<K, number>>) =>
  Object.fromEntries(Object.entries<number>(cur).map(([k, v]) => [k, clamp(v - (from[k as K] ?? 0) + (to[k as K] ?? 0))])) as Record<K, number>
const bat = (s1: BatterStyles['s1']) => (p: Player): Player => p.position === 'P' ? p
  : { ...p, bat: shift(p.bat, BATTER_STYLES.s1[p.batStyles.s1].ratings ?? {}, BATTER_STYLES.s1[s1].ratings ?? {}), batStyles: { ...p.batStyles, s1 }, dist: { ...BASE_DIST, ...BATTER_STYLES.s1[s1].dist } }
const athlete = (s5: NonNullable<BatterStyles['s5']>) => (p: Player): Player => p.position === 'P' ? p
  : { ...p, bat: shift(p.bat, BATTER_STYLES.s5[p.batStyles.s5 ?? 'balanced'].ratings ?? {}, BATTER_STYLES.s5[s5].ratings ?? {}), batStyles: { ...p.batStyles, s5 } }
const pit = (s1: PitcherStyles['s1']) => (p: Player): Player => p.position !== 'P' ? p
  : { ...p, pitch: shift(p.pitch!, PITCHER_STYLES.s1[p.pitchStyles!.s1].ratings ?? {}, PITCHER_STYLES.s1[s1].ratings ?? {}), pitchStyles: { ...p.pitchStyles!, s1 }, dist: { ...BASE_DIST, ...PITCHER_STYLES.s1[s1].dist } }
const mapSide = (s: TeamGameSide, f: (p: Player) => Player): TeamGameSide =>
  ({ ...s, lineup: s.lineup.map(x => ({ ...x, player: f(x.player) })), bench: s.bench.map(f), startingPitcher: f(s.startingPitcher), bullpen: s.bullpen.map(f) })

/** 경기당 득실차. 같은 경기 번호는 같은 난수로 시작한다 */
function net(f?: (p: Player) => Player, games = 2500): number {
  let d = 0, n = 0
  for (let g = 0; g < 8; g++) {
    const gen = createRng(100 + g), h = makeSide(gen, 'h', { mean: 50 }), a = makeSide(gen, 'a', { mean: 50 })
    const mine = f ? mapSide(h, f) : h
    for (let i = 0; i < games; i++) {
      const home = i % 2 === 0
      const r = simulateGame({ home: home ? mine : a, away: home ? a : mine, weather: indoor, postseason: false }, createRng(g * 100000 + i))
      d += home ? r.homeRuns - r.awayRuns : r.awayRuns - r.homeRuns; n++
    }
  }
  return d / n
}

test('1축·5축 스타일은 한 팀 전원이 골라도 경기당 득실차가 평균 팀 대비 ±0.35 안', () => {
  const base = net()
  for (const s of ['power', 'contact', 'eye', 'gap', 'slugEye', 'allround', 'hardGb', 'pullAir'] as const) expect(Math.abs(net(bat(s)) - base), s).toBeLessThan(0.35)
  for (const s of ['runner', 'defender', 'cannon'] as const) expect(Math.abs(net(athlete(s)) - base), s).toBeLessThan(0.35)
  for (const s of ['power', 'command', 'funky', 'groundball', 'flyball', 'eater', 'doctorK'] as const) expect(Math.abs(net(pit(s)) - base), s).toBeLessThan(0.35)
}, 1500000)
