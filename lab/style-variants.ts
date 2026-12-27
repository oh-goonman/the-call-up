import { simulateGame, type TeamGameSide } from '../src/sim/game'
import { createRng } from '../src/sim/rng'
import { BASE_DIST, BATTER_STYLES, PITCHER_STYLES } from '../src/sim/styles'
import type { BatterStyles, PitcherStyles, Player } from '../src/sim/types'
import { indoor, makeSide } from '../tests/sim/fixtures'

// 한 팀 전원의 스타일 1축(또는 5축)만 바꿔, 같은 리그·같은 경기 번호에서 득실차가 얼마나 달라지는지 본다.
// style-new-balance 시험과 밸런스 실험실(npm run lab -- styles)이 함께 쓴다.
const clamp = (x: number) => Math.max(1, Math.min(99, x))
const shift = <K extends string>(cur: Record<K, number>, from: Partial<Record<K, number>>, to: Partial<Record<K, number>>) =>
  Object.fromEntries(Object.entries<number>(cur).map(([k, v]) => [k, clamp(v - (from[k as K] ?? 0) + (to[k as K] ?? 0))])) as Record<K, number>
export const bat = (s1: BatterStyles['s1']) => (p: Player): Player => p.position === 'P' ? p
  : { ...p, bat: shift(p.bat, BATTER_STYLES.s1[p.batStyles.s1].ratings ?? {}, BATTER_STYLES.s1[s1].ratings ?? {}), batStyles: { ...p.batStyles, s1 }, dist: { ...BASE_DIST, ...BATTER_STYLES.s1[s1].dist } }
export const athlete = (s5: NonNullable<BatterStyles['s5']>) => (p: Player): Player => p.position === 'P' ? p
  : { ...p, bat: shift(p.bat, BATTER_STYLES.s5[p.batStyles.s5 ?? 'balanced'].ratings ?? {}, BATTER_STYLES.s5[s5].ratings ?? {}), batStyles: { ...p.batStyles, s5 } }
export const pit = (s1: PitcherStyles['s1']) => (p: Player): Player => p.position !== 'P' ? p
  : { ...p, pitch: shift(p.pitch!, PITCHER_STYLES.s1[p.pitchStyles!.s1].ratings ?? {}, PITCHER_STYLES.s1[s1].ratings ?? {}), pitchStyles: { ...p.pitchStyles!, s1 }, dist: { ...BASE_DIST, ...PITCHER_STYLES.s1[s1].dist } }
export const mapSide = (s: TeamGameSide, f: (p: Player) => Player): TeamGameSide =>
  ({ ...s, lineup: s.lineup.map(x => ({ ...x, player: f(x.player) })), bench: s.bench.map(f), startingPitcher: f(s.startingPitcher), bullpen: s.bullpen.map(f) })

export const BAT_S1 = ['power', 'contact', 'eye', 'gap', 'slugEye', 'allround'] as const
export const BAT_S5 = ['runner', 'defender', 'cannon'] as const
export const PIT_S1 = ['power', 'command', 'funky', 'groundball', 'flyball', 'eater', 'doctorK'] as const

/** 변형 이름: 'base'는 그대로, 'bat:power'·'run:runner'·'pit:command'처럼 축과 스타일 */
export const VARIANTS = ['base', ...BAT_S1.map(s => `bat:${s}`), ...BAT_S5.map(s => `run:${s}`), ...PIT_S1.map(s => `pit:${s}`)]

export function variantFn(v: string): ((p: Player) => Player) | undefined {
  const [axis, s] = v.split(':')
  if (axis === 'base') return undefined
  if (axis === 'bat') return bat(s as BatterStyles['s1'])
  if (axis === 'run') return athlete(s as NonNullable<BatterStyles['s5']>)
  if (axis === 'pit') return pit(s as PitcherStyles['s1'])
  throw new Error(`알 수 없는 변형 ${v}`)
}

/** 리그 번호 하나의 두 팀(평균 50). 시험과 같은 씨앗 규칙 */
export function leagueSides(league: number): { h: TeamGameSide; a: TeamGameSide } {
  const gen = createRng(100 + league)
  return { h: makeSide(gen, 'h', { mean: 50 }), a: makeSide(gen, 'a', { mean: 50 }) }
}

/** 리그 league의 경기 i에서 내 팀(h, 변형 적용)의 득실차. 홀짝으로 홈·원정을 번갈아 둔다 */
export function gameNet(mine: TeamGameSide, a: TeamGameSide, league: number, i: number): number {
  const home = i % 2 === 0
  const r = simulateGame({ home: home ? mine : a, away: home ? a : mine, weather: indoor, postseason: false }, createRng(league * 100000 + i))
  return home ? r.homeRuns - r.awayRuns : r.awayRuns - r.homeRuns
}
