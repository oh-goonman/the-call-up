import { simulateGame, type TeamGameSide } from '../src/sim/game'
import { createRng } from '../src/sim/rng'
import type { BatRating, Player } from '../src/sim/types'
import { indoor } from '../tests/sim/fixtures'
import { list, meanSe, num, sec, table, f, type Opts, type Pool } from './stats'
import { leagueSides, mapSide } from './style-variants'

// 타자 능력치별 효과: 한 팀 야수 전원(주전·벤치)의 능력치 하나만 +delta 올리고, 같은 리그·같은 경기 씨앗으로
// 기본 팀과 짝지어 경기당 득점·실점·득실차를 본다. 수비·송구·주력은 실점(수비)에도 작용하므로 득실차로 견준다.

const KEYS: BatRating[] = ['contact', 'power', 'eye', 'speed', 'fielding', 'arm']
const KO: Record<BatRating, string> = { contact: '컨택', power: '파워', eye: '선구안', speed: '주력', fielding: '수비', arm: '송구' }

export type BatRatingsTask = { kind: 'batRatings'; league: number; from: number; to: number; keys: BatRating[]; delta: number }
type Line = { rs: number; ra: number; pa: number; ab: number; h: number; d: number; t: number; hr: number; bb: number; hbp: number; sf: number; k: number; sb: number; e: number }
export type BatRatingsResult = { league: number; n: number; base: Line; v: Record<string, Line> }

const empty = (): Line => ({ rs: 0, ra: 0, pa: 0, ab: 0, h: 0, d: 0, t: 0, hr: 0, bb: 0, hbp: 0, sf: 0, k: 0, sb: 0, e: 0 })
const bump = (key: BatRating, d: number) => (p: Player): Player => p.position === 'P' ? p : { ...p, bat: { ...p.bat, [key]: Math.max(1, Math.min(99, p.bat[key] + d)) } }

function play(mine: TeamGameSide, a: TeamGameSide, league: number, i: number, acc: Line): void {
  const home = i % 2 === 0
  const r = simulateGame({ home: home ? mine : a, away: home ? a : mine, weather: indoor, postseason: false }, createRng(league * 100000 + i))
  acc.rs += home ? r.homeRuns : r.awayRuns
  acc.ra += home ? r.awayRuns : r.homeRuns
  const own = new Set([...mine.lineup.map(l => l.player.id), ...mine.bench.map(p => p.id)])
  for (const [id, l] of Object.entries(r.batting)) {
    if (!own.has(id)) continue
    acc.pa += l.pa; acc.ab += l.ab; acc.h += l.h; acc.d += l.d; acc.t += l.t; acc.hr += l.hr; acc.bb += l.bb; acc.hbp += l.hbp; acc.sf += l.sf; acc.k += l.k; acc.sb += l.sb; acc.e += l.e ?? 0
  }
}

export function batRatingsTask(t: BatRatingsTask): BatRatingsResult {
  const { h, a } = leagueSides(t.league)
  const sides = t.keys.map(k => mapSide(h, bump(k, t.delta)))
  const base = empty(), v: Record<string, Line> = Object.fromEntries(t.keys.map(k => [k, empty()]))
  for (let i = t.from; i < t.to; i++) {
    play(h, a, t.league, i, base)
    t.keys.forEach((k, j) => play(sides[j], a, t.league, i, v[k]))
  }
  return { league: t.league, n: t.to - t.from, base, v }
}

export async function runBatRatings(o: Opts, pool: Pool): Promise<void> {
  const keys = (list(o, 'only') as BatRating[] | undefined) ?? KEYS
  const leagues = num(o, 'leagues', 48), games = num(o, 'games', 200), delta = num(o, 'delta', 10), chunk = num(o, 'chunk', 100), t0 = performance.now()
  const tasks: BatRatingsTask[] = []
  for (let l = 0; l < leagues; l++) for (let from = 0; from < games; from += chunk) tasks.push({ kind: 'batRatings', league: l, from, to: Math.min(games, from + chunk), keys, delta })
  const res = await pool.run<BatRatingsResult>(tasks)
  const sum = (ls: Line[]) => ls.reduce((x, y) => Object.fromEntries(Object.keys(x).map(k => [k, x[k as keyof Line] + y[k as keyof Line]])) as Line, empty())
  const n = leagues * games
  const line = (s: Line) => [(s.h / s.ab).toFixed(3), ((s.h + s.bb + s.hbp) / (s.ab + s.bb + s.hbp + s.sf)).toFixed(3), ((s.h + s.d + 2 * s.t + 3 * s.hr) / s.ab).toFixed(3),
    (100 * s.k / s.pa).toFixed(1), (100 * s.bb / s.pa).toFixed(1), (s.sb / n).toFixed(2), (s.e / n).toFixed(2)]
  const base = sum(res.map(r => r.base))
  const rows = [['능력치', '득점', '실점', `+${delta} 득실차`, '±2σ', '타율', '출루', '장타', '삼진%', '볼넷%', '도루/경기', '실책/경기'],
    ['(기본)', (base.rs / n).toFixed(3), (base.ra / n).toFixed(3), '', '', ...line(base)]]
  for (const k of keys) {
    // 리그마다 짝 차이 하나(경기당 득실차 변화)를 표본으로 구간을 낸다
    const per = Array.from({ length: leagues }, (_, l) => { const rs = res.filter(r => r.league === l); return rs.reduce((s, r) => s + (r.v[k].rs - r.v[k].ra) - (r.base.rs - r.base.ra), 0) / games })
    const { mean, se } = meanSe(per), s = sum(res.map(r => r.v[k]))
    rows.push([`${KO[k]}(${k})`, f((s.rs - base.rs) / n), f((s.ra - base.ra) / n), f(mean), (2 * se).toFixed(3), ...line(s)])
  }
  console.log(table(rows))
  console.log(`\n리그 ${leagues}개 × ${games}경기 × ${keys.length + 1}팀 · ${sec(performance.now() - t0)}. 득점·실점은 기본 팀 대비 변화`)
}
