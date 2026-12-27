import { createRng } from '../src/sim/rng'
import { addCounts, leagueCounts, leagueRates, type LeagueCounts, type LeagueStats } from '../tests/sim/fixtures'
import { num, sec, table, type Opts, type Pool } from './stats'

// 리그 평균: 씨앗마다 30팀 리그를 새로 만들어 나눠 돌리고, 비율이 아니라 원 집계를 더한 뒤 비율을 낸다.
// calibration 시험의 runLeague는 난수 하나를 이어 쓰므로 값이 똑같지는 않고 통계적으로 맞는다.

export type LeagueTask = { kind: 'league'; seed: number; games: number }
export const leagueTask = (t: LeagueTask): LeagueCounts => leagueCounts(createRng(t.seed), t.games)

// calibration.test.ts의 '리그 평균이 MLB 수준' 범위
const RANGE: Partial<Record<keyof LeagueStats, [number, number]>> = {
  avg: [0.23, 0.255], runsPerTeamGame: [4.1, 4.9], kRate: [0.205, 0.245], babip: [0.278, 0.302], sbPerTeamGame: [0.35, 0.9], sbSuccess: [0.72, 0.84],
}

export async function runLeagueAvg(o: Opts, pool: Pool): Promise<void> {
  const games = num(o, 'games', 6000), shards = num(o, 'shards', Math.max(pool.workers * 3, 8)), seed = num(o, 'seed', 2026)
  const per = Math.ceil(games / shards), t0 = performance.now()
  const res = await pool.run<LeagueCounts>(Array.from({ length: shards }, (_, i) => ({ kind: 'league', seed: seed + i, games: per })))
  const s = leagueRates(res.reduce(addCounts))
  const rows = [['지표', '값', '시험 범위', '']]
  for (const [k, v] of Object.entries(s) as [keyof LeagueStats, number][]) {
    const r = RANGE[k]
    rows.push([k, v.toFixed(3), r ? `${r[0]} ~ ${r[1]}` : '', r ? (v > r[0] && v < r[1] ? '안' : '밖!') : ''])
  }
  console.log(table(rows))
  console.log(`\n리그 ${shards}개 × ${per}경기 · ${sec(performance.now() - t0)}`)
}
