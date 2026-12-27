import { playDay } from '../src/career/day'
import { levelStats } from '../src/career/level-stats'
import { clubKey, createWorld } from '../src/career/world'
import { TEAMS } from '../src/data/teams'
import { hashSeed } from '../src/sim/rng'
import type { PitchRating } from '../src/sim/types'
import { addCounts, leagueRates, type LeagueCounts } from '../tests/sim/fixtures'
import { hitterInput } from '../tests/career/fixtures'
import { meanSe, num, sec, table, type Opts, type Pool } from './stats'

// 시즌: 씨앗마다 월드를 새로 만들어 정규시즌 일정을 끝까지 치른다(하루 처리는 playDay만, 오프시즌·구단 운영 없음).
// 시즌은 하루씩 이어지므로 씨앗 하나가 작업 하나다. 메이저 기록을 더해 리그 평균과 팀 승률 폭을 본다.

export type SeasonTask = { kind: 'season'; seed: number; boost?: { key: PitchRating; delta: number } }
export type SeasonResult = { counts: LeagueCounts; winPct: number[]; ms: number; hash: number; ra: number[] }

const KEYS = ['ab', 'h', 'hr', 'k', 'pa', 'sf', 'sb', 'cs', 'bb', 'hbp', 'd', 't'] as const

export function seasonTask(t: SeasonTask): SeasonResult {
  const t0 = performance.now()
  const w = createWorld({ seed: t.seed, me: hitterInput })
  // 능력치 실험: 짝수 번째 구단(모든 레벨) 소속 투수 전원의 능력치 하나를 올린다
  if (t.boost) for (const [i, team] of TEAMS.entries()) if (i % 2 === 0) for (const [key, ids] of Object.entries(w.clubs)) if (key.startsWith(`${team.id}:`))
    for (const id of ids) { const p = w.players[id]; if (p.pitch) p.pitch[t.boost.key] = Math.max(1, Math.min(99, p.pitch[t.boost.key] + t.boost.delta)) }
  while (w.phase === 'season' && w.dayIndex < w.schedule.length) playDay(w)
  const c = { games: 0, runs: 0, ...Object.fromEntries(KEYS.map(k => [k, 0])) } as LeagueCounts
  for (const id of Object.keys(w.players)) {
    const mlb = levelStats(w, id).find(r => r.level === 'MLB')?.stat.bat
    if (!mlb) continue
    for (const k of KEYS) c[k] += mlb[k] ?? 0
    c.runs += mlb.r ?? 0
  }
  const winPct = TEAMS.map(x => { const s = w.standings[clubKey(x.id, 'MLB')]; return s.w / Math.max(1, s.w + s.l) })
  c.games = TEAMS.reduce((s, x) => { const st = w.standings[clubKey(x.id, 'MLB')]; return s + st.w + st.l }, 0) / 2
  const ra = TEAMS.map(x => { const st = w.standings[clubKey(x.id, 'MLB')]; return st.ra / Math.max(1, st.w + st.l) })
  return { counts: c, winPct, ms: performance.now() - t0, hash: hashSeed(JSON.stringify(w)), ra }   // 시즌 끝 월드 전체의 검사합: 최적화 전후가 같아야 한다
}

export async function runSeason(o: Opts, pool: Pool): Promise<void> {
  const seeds = num(o, 'seeds', pool.workers), seed = num(o, 'seed', 1), t0 = performance.now()
  console.log('정규시즌: 경기만 치른다(구단 운영·트레이드·콜업 판단 없음)')
  const res = await pool.run<SeasonResult>(Array.from({ length: seeds }, (_, i) => ({ kind: 'season', seed: seed + i })))
  const s = leagueRates(res.map(r => r.counts).reduce(addCounts))
  console.log(table([['지표', '값'], ...Object.entries(s).map(([k, v]) => [k, v.toFixed(3)])]))
  // 실제 MLB 팀 승률 표준편차는 대략 0.06~0.08
  const sd = res.map(r => meanSe(r.winPct).sd)
  console.log(`\n팀 승률 표준편차 ${meanSe(sd).mean.toFixed(3)} (시즌별 ${sd.map(x => x.toFixed(3)).join(' ')})`)
  console.log(`검사합 ${res.map(r => r.hash.toString(16)).join(' ')}`)
  console.log(`시즌 ${seeds}개 · 시즌당 ${sec(meanSe(res.map(r => r.ms)).mean)} · 전체 ${sec(performance.now() - t0)}`)
}

/** 시즌 단위 능력치 효과: 짝수 번째 구단 투수 전원 +delta. 같은 씨앗의 기본 시즌과 짝지어 (올린 구단 − 나머지)의 경기당 실점 차이를 본다 */
export async function runSeasonRatings(o: Opts, pool: Pool): Promise<void> {
  const seeds = num(o, 'seeds', 12), seed = num(o, 'seed', 1), delta = num(o, 'delta', 10), t0 = performance.now()
  const keys = (o.only?.split(',') ?? ['stamina', 'velocity', 'control']) as PitchRating[]
  const tasks: SeasonTask[] = []
  for (let i = 0; i < seeds; i++) { tasks.push({ kind: 'season', seed: seed + i }); for (const key of keys) tasks.push({ kind: 'season', seed: seed + i, boost: { key, delta } }) }
  const res = await pool.run<SeasonResult>(tasks)
  const gap = (ra: number[]) => { let a = 0, b = 0; ra.forEach((x, i) => { if (i % 2 === 0) a += x; else b += x }); return a / Math.ceil(ra.length / 2) - b / Math.floor(ra.length / 2) }
  const rows = [['능력치', `+${delta} 실점/경기(시즌)`, '±2σ']]
  keys.forEach((key, k) => {
    const per = Array.from({ length: seeds }, (_, i) => gap(res[i * (keys.length + 1) + 1 + k].ra) - gap(res[i * (keys.length + 1)].ra))
    const { mean, se } = meanSe(per)
    rows.push([key, (mean >= 0 ? '+' : '') + mean.toFixed(3), (2 * se).toFixed(3)])
  })
  console.log(table(rows))
  console.log(`\n시즌 ${tasks.length}개(씨앗 ${seeds}개) · ${sec(performance.now() - t0)}`)
}
