import { playDay } from '../src/career/day'
import { levelStats } from '../src/career/level-stats'
import { clubKey, createWorld } from '../src/career/world'
import { TEAMS } from '../src/data/teams'
import { hashSeed } from '../src/sim/rng'
import type { PitchRating } from '../src/sim/types'
import { addCounts, leagueRates, type LeagueCounts } from '../tests/support/sim'
import { hitterInput } from '../tests/support/career'
import { meanSe, num, sec, table, type Opts, type Pool } from './stats'

// 시즌: 씨앗마다 월드를 새로 만들어 정규시즌 일정을 끝까지 치른다(하루 처리는 playDay만, 오프시즌·구단 운영 없음).
// 시즌은 하루씩 이어지므로 씨앗 하나가 작업 하나다. 메이저 기록을 더해 리그 평균과 팀 승률 폭을 본다.

export type SeasonTask = { kind: 'season'; seed: number; boost?: { key: PitchRating; delta: number } }
type Hit = { pa: number; ab: number; h: number; d: number; t: number; hr: number; bb: number; hbp: number; sf: number; k: number; sb: number; cs: number }
export type SeasonResult = { counts: LeagueCounts; winPct: number[]; ms: number; hash: number; ra: number[]; hitters: Hit[]; starters: [stamina: number, outsPerStart: number][] }

const KEYS = ['ab', 'h', 'hr', 'k', 'pa', 'sf', 'sb', 'cs', 'bb', 'hbp', 'd', 't'] as const

export function seasonTask(t: SeasonTask): SeasonResult {
  const t0 = performance.now()
  const w = createWorld({ seed: t.seed, me: hitterInput })
  // 능력치 실험: 짝수 번째 구단(모든 레벨) 소속 투수 전원의 능력치 하나를 올린다
  if (t.boost) for (const [i, team] of TEAMS.entries()) if (i % 2 === 0) for (const [key, ids] of Object.entries(w.clubs)) if (key.startsWith(`${team.id}:`))
    for (const id of ids) { const p = w.players[id]; if (p.pitch) p.pitch[t.boost.key] = Math.max(1, Math.min(99, p.pitch[t.boost.key] + t.boost.delta)) }
  while (w.phase === 'season' && w.dayIndex < w.schedule.length) playDay(w)
  const c = { games: 0, runs: 0, ...Object.fromEntries(KEYS.map(k => [k, 0])) } as LeagueCounts
  const hitters: Hit[] = [], starters: [number, number][] = []
  for (const id of Object.keys(w.players)) {
    const line = levelStats(w, id).find(r => r.level === 'MLB')?.stat, mlb = line?.bat
    if (!line || !mlb) continue
    const pit = w.players[id].pitch
    if (pit && line.gs >= 10 && line.gs >= 0.8 * line.g) starters.push([pit.stamina, line.pitch.outs / line.gs])
    for (const k of KEYS) c[k] += mlb[k] ?? 0
    c.runs += mlb.r ?? 0
    if (w.players[id].position !== 'P') hitters.push({ pa: mlb.pa, ab: mlb.ab, h: mlb.h, d: mlb.d, t: mlb.t, hr: mlb.hr, bb: mlb.bb, hbp: mlb.hbp, sf: mlb.sf, k: mlb.k, sb: mlb.sb, cs: mlb.cs })
  }
  const winPct = TEAMS.map(x => { const s = w.standings[clubKey(x.id, 'MLB')]; return s.w / Math.max(1, s.w + s.l) })
  c.games = TEAMS.reduce((s, x) => { const st = w.standings[clubKey(x.id, 'MLB')]; return s + st.w + st.l }, 0) / 2
  const ra = TEAMS.map(x => { const st = w.standings[clubKey(x.id, 'MLB')]; return st.ra / Math.max(1, st.w + st.l) })
  const teamGames = c.games * 2 / TEAMS.length
  return { counts: c, winPct, ms: performance.now() - t0, hash: hashSeed(JSON.stringify(w)), ra, hitters: hitters.filter(x => x.pa >= 3.1 * teamGames), starters }   // 규정타석 타자만   // 시즌 끝 월드 전체의 검사합: 최적화 전후가 같아야 한다
}

export async function runSeason(o: Opts, pool: Pool): Promise<void> {
  const seeds = num(o, 'seeds', pool.workers), seed = num(o, 'seed', 1), t0 = performance.now()
  console.log('정규시즌: 경기만 치른다(구단 운영·트레이드·콜업 판단 없음)')
  const res = await pool.run<SeasonResult>(Array.from({ length: seeds }, (_, i) => ({ kind: 'season', seed: seed + i })))
  const s = leagueRates(res.map(r => r.counts).reduce(addCounts))
  console.log(table([['지표', '값'], ...Object.entries(s).map(([k, v]) => [k, v.toFixed(3)])]))
  // 실제 MLB 팀 승률 표준편차는 대략 0.06~0.08
  const sd = res.map(r => meanSe(r.winPct).sd)
  // 선발의 체력과 선발 1회당 이닝: 체력이 이닝을 얼마나 늘리는지(최소제곱 기울기)
  const sp = res.flatMap(r => r.starters), mx = sp.reduce((a, x) => a + x[0], 0) / sp.length, my = sp.reduce((a, x) => a + x[1], 0) / sp.length
  const slope = sp.reduce((a, x) => a + (x[0] - mx) * (x[1] - my), 0) / sp.reduce((a, x) => a + (x[0] - mx) ** 2, 0)
  console.log(`\n선발(선발 10회 이상) ${sp.length}명 · 체력 평균 ${mx.toFixed(1)} · 선발당 ${(my / 3).toFixed(2)}이닝 · 체력 +10에 ${(slope * 10 / 3).toFixed(2)}이닝`)
  console.log(`팀 승률 표준편차 ${meanSe(sd).mean.toFixed(3)} (시즌별 ${sd.map(x => x.toFixed(3)).join(' ')})`)
  // 규정타석 타자 기록 분포(시즌 평균): 능력치 차이가 기록 차이를 얼마나 만드는지 실제와 견준다
  const per = (f: (r: SeasonResult) => number) => (res.reduce((a, r) => a + f(r), 0) / res.length).toFixed(1)
  const q = (xs: number[], p: number) => { const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(p * s.length))] }
  const avg = (x: Hit) => x.h / x.ab, iso = (x: Hit) => (x.d + 2 * x.t + 3 * x.hr) / x.ab, obp = (x: Hit) => (x.h + x.bb + x.hbp) / (x.ab + x.bb + x.hbp + x.sf)
  const mean = (f: (r: SeasonResult) => number) => res.reduce((a, r) => a + f(r), 0) / res.length
  console.log(table([['규정타석 타자(시즌 평균)', '값'],
    ['인원', per(r => r.hitters.length)],
    ['홈런 1위 / 상위 10%', `${per(r => Math.max(...r.hitters.map(x => x.hr)))} / ${per(r => q(r.hitters.map(x => x.hr), 0.9))}`],
    ['30홈런 이상 / 40홈런 이상', `${per(r => r.hitters.filter(x => x.hr >= 30).length)} / ${per(r => r.hitters.filter(x => x.hr >= 40).length)}`],
    ['도루 1위 / 상위 10% / 중앙값', `${per(r => Math.max(...r.hitters.map(x => x.sb)))} / ${per(r => q(r.hitters.map(x => x.sb), 0.9))} / ${per(r => q(r.hitters.map(x => x.sb), 0.5))}`],
    ['도루 순위 1·5·10·25·50위', [1, 5, 10, 25, 50].map(k => per(r => [...r.hitters.map(x => x.sb)].sort((x, y) => y - x)[k - 1] ?? 0)).join(' / ')],
    ['홈런 순위 1·5·10·25·50위', [1, 5, 10, 25, 50].map(k => per(r => [...r.hitters.map(x => x.hr)].sort((x, y) => y - x)[k - 1] ?? 0)).join(' / ')],
    ['20도루 이상 / 40도루 이상', `${per(r => r.hitters.filter(x => x.sb >= 20).length)} / ${per(r => r.hitters.filter(x => x.sb >= 40).length)}`],
    ['타율 1위 / 3할 이상', `${mean(r => Math.max(...r.hitters.map(avg))).toFixed(3)} / ${per(r => r.hitters.filter(x => avg(x) >= 0.3).length)}`],
    ['타율 상위 10% / 하위 10%', `${mean(r => q(r.hitters.map(avg), 0.9)).toFixed(3)} / ${mean(r => q(r.hitters.map(avg), 0.1)).toFixed(3)}`],
    ['출루 1위 / 장타력(ISO) 1위', `${mean(r => Math.max(...r.hitters.map(obp))).toFixed(3)} / ${mean(r => Math.max(...r.hitters.map(iso))).toFixed(3)}`],
    ['ISO 상위 10% / 하위 10%', `${mean(r => q(r.hitters.map(iso), 0.9)).toFixed(3)} / ${mean(r => q(r.hitters.map(iso), 0.1)).toFixed(3)}`],
    ['삼진% 상위 10% / 하위 10%', `${mean(r => q(r.hitters.map(x => x.k / x.pa), 0.9) * 100).toFixed(1)} / ${mean(r => q(r.hitters.map(x => x.k / x.pa), 0.1) * 100).toFixed(1)}`],
    ['볼넷% 상위 10% / 하위 10%', `${mean(r => q(r.hitters.map(x => x.bb / x.pa), 0.9) * 100).toFixed(1)} / ${mean(r => q(r.hitters.map(x => x.bb / x.pa), 0.1) * 100).toFixed(1)}`],
  ]))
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
