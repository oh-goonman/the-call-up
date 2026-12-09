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
  const gen = (position: Player['position']) => generatePlayer(rng, { level: 'MLB', position, mean: opts.mean })
  const lineup: LineupSpot[] = LINEUP_POS.map(position => ({ player: gen(position), position }))
  const bench = Array.from({ length: opts.bench ?? 4 }, (_, i) => gen(BENCH_POS[i % BENCH_POS.length]))
  const startingPitcher = gen('P')
  const bullpen = Array.from({ length: opts.bullpen ?? 8 }, () => gen('P'))
  const players = new Map([...lineup.map(s => s.player), ...bench, startingPitcher, ...bullpen].map(p => [p.id, p]))
  const plan = defaultPlan({ lineupIds: lineup.map(s => s.player.id), benchIds: bench.map(p => p.id), availableRelieverIds: bullpen.map(p => p.id) }, players)
  return { teamId, lineup, bench, startingPitcher, bullpen, plan }
}
