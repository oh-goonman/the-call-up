import type { Rng } from '../../src/sim/rng'
import { generatePlayer } from '../../src/career/generate'
import { defaultPlan } from '../../src/sim/plan'
import type { TeamGameSide, LineupSpot } from '../../src/sim/game'
import type { Player } from '../../src/sim/types'
import type { Weather } from '../../src/sim/weather'

export const indoor: Weather = { tempC: 22, windOut: 0, rain: false, indoor: true }

const LINEUP_POS = ['C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF', 'DH'] as const
const BENCH_POS = ['C', 'SS', 'CF', '2B', '3B', 'LF'] as const

export function makeSide(rng: Rng, teamId: string, opts: { bullpen?: number; bench?: number; mean?: number } = {}): TeamGameSide {
  const gen = (position: Player['position']) => ({ ...generatePlayer(rng, { level: 'MLB', position, mean: opts.mean }), bats: 'S' as const }) // 스위치로 두어 좌우 상성이 비교 시험을 흔들지 않게 한다
  const lineup: LineupSpot[] = LINEUP_POS.map(position => ({ player: gen(position), position }))
  const bench = Array.from({ length: opts.bench ?? 4 }, (_, i) => gen(BENCH_POS[i % BENCH_POS.length]))
  const startingPitcher = gen('P')
  const bullpen = Array.from({ length: opts.bullpen ?? 8 }, () => gen('P'))
  const players = new Map([...lineup.map(s => s.player), ...bench, startingPitcher, ...bullpen].map(p => [p.id, p]))
  const plan = defaultPlan({ lineupIds: lineup.map(s => s.player.id), benchIds: bench.map(p => p.id), availableRelieverIds: bullpen.map(p => p.id) }, players)
  return { teamId, lineup, bench, startingPitcher, bullpen, plan }
}

// ---- Task 9: 리그 평균·스타일 균형 측정 도구 ----
import { createRng, pick as pickR } from '../../src/sim/rng'
import { simulateGame } from '../../src/sim/game'
import { resolvePaPitches } from '../../src/sim/pitch'
import { type PaResult } from '../../src/sim/pa'
import { BASE_DIST, BATTER_STYLES, PITCHER_STYLES } from '../../src/sim/styles'
import type { BatterStyles, PitcherStyles } from '../../src/sim/types'
import { TEAMS } from '../../src/data/teams'
import { MLB_PARKS } from '../../src/data/parks-geometry'

export type LeagueStats = { obp: number; slg: number; bbRate: number; hrRate: number; avg: number; runsPerTeamGame: number; kRate: number; babip: number; sbPerTeamGame: number; sbSuccess: number }

export type LeagueCounts = { games: number; ab: number; h: number; hr: number; k: number; pa: number; sf: number; sb: number; cs: number; runs: number; bb: number; hbp: number; d: number; t: number }
const COUNT_KEYS = ['ab', 'h', 'hr', 'k', 'pa', 'sf', 'sb', 'cs', 'bb', 'hbp', 'd', 't'] as const

/** 리그 30팀(평균 50)을 만들어 games경기를 돌린 원 집계. 실험실은 씨앗별로 나눠 돌린 뒤 더한다 */
export function leagueCounts(rng: Rng, games: number): LeagueCounts {
  const sides = TEAMS.map(t => makeSide(rng, t.id, { mean: 50 }))
  const c: LeagueCounts = { games, runs: 0, ...Object.fromEntries(COUNT_KEYS.map(k => [k, 0])) } as LeagueCounts
  for (let i = 0; i < games; i++) {
    const home = pickR(rng, sides)
    let away = pickR(rng, sides)
    while (away === home) away = pickR(rng, sides)
    const g = simulateGame({ home, away, weather: indoor, postseason: false, park: MLB_PARKS[home.teamId] }, rng)
    c.runs += g.homeRuns + g.awayRuns
    for (const l of Object.values(g.batting)) for (const k of COUNT_KEYS) c[k] += l[k]
  }
  return c
}

export function addCounts(a: LeagueCounts, b: LeagueCounts): LeagueCounts {
  return Object.fromEntries(Object.keys(a).map(k => [k, a[k as keyof LeagueCounts] + b[k as keyof LeagueCounts]])) as LeagueCounts
}

export const runLeague = (rng: Rng, games: number): LeagueStats => leagueRates(leagueCounts(rng, games))

export function leagueRates({ games, ab, h, hr, k, pa, sf, sb, cs, runs, bb, hbp, d, t }: LeagueCounts): LeagueStats {
  return {
    obp: (h + bb + hbp) / (ab + bb + hbp + sf), slg: (h + d + 2 * t + 3 * hr) / ab, bbRate: bb / pa, hrRate: hr / pa,
    avg: h / ab, runsPerTeamGame: runs / (games * 2), kRate: k / pa, babip: (h - hr) / (ab - k - hr + sf),
    sbPerTeamGame: sb / (games * 2), sbSuccess: sb / (sb + cs),
  }
}

export type Line = { avg: number; obp: number; slg: number; kRate: number; hrRate: number }

export function paLine(batter: Player, pitcher: Player, n: number, seed: number): Line {
  const r = createRng(seed)
  const rs: PaResult[] = Array.from({ length: n }, () => resolvePaPitches({ batter, pitcher, defenseFielding: 50, weather: indoor,
    clutch: false, timesFaced: 1, guessTarget: null, postseason: false }, r))
  const c = (o: string) => rs.filter(x => x.outcome === o).length
  const hits = c('1B') + c('2B') + c('3B') + c('HR'), abN = n - c('BB') - c('HBP')
  return {
    avg: hits / abN, obp: (hits + c('BB') + c('HBP')) / n,
    slg: (c('1B') + 2 * c('2B') + 3 * c('3B') + 4 * c('HR')) / abN, kRate: c('K') / n, hrRate: c('HR') / n,
  }
}

export function styledBatter(s1: BatterStyles['s1']): Player {
  const base = generatePlayer(createRng(11), { level: 'MLB', position: '1B', mean: 50 })
  const alloc = BATTER_STYLES.s1[s1].ratings ?? {}
  const bat = Object.fromEntries(Object.keys(base.bat).map(k => [k, 50 + (alloc[k as keyof typeof alloc] ?? 0)])) as Player['bat']
  return { ...base, bats: 'S', bat, batStyles: { s1, s2: 'guess', s3: 'calm' }, dist: { ...BASE_DIST, ...BATTER_STYLES.s1[s1].dist } }
}

export function styledPitcher(s1: PitcherStyles['s1']): Player {
  const base = generatePlayer(createRng(12), { level: 'MLB', position: 'P', mean: 50 })
  const alloc = PITCHER_STYLES.s1[s1].ratings ?? {}
  const pitch = Object.fromEntries(Object.keys(base.pitch!).map(k => [k, 50 + (alloc[k as keyof typeof alloc] ?? 0)])) as NonNullable<Player['pitch']>
  return { ...base, pitch, pitchStyles: { s1, s2: 'cat', s3: 'calculated' }, dist: { ...BASE_DIST, ...PITCHER_STYLES.s1[s1].dist } }
}
