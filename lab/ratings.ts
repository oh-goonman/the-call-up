import { simulateGame, type TeamGameSide } from '../src/sim/game'
import { createRng } from '../src/sim/rng'
import type { PitchRating, Player } from '../src/sim/types'
import { indoor } from '../tests/sim/fixtures'
import { list, meanSe, num, sec, table, f, type Opts, type Pool } from './stats'
import { leagueSides, mapSide } from './style-variants'

// 능력치별 실점 효과: 한 팀 투수 전원의 능력치 하나만 +delta 올리고, 같은 리그·같은 경기 씨앗으로
// 기본 팀과 짝지어 경기당 실점 차이를 본다. 상대 타석의 삼진·볼넷·홈런·땅볼 비율도 함께 센다.

const KEYS: PitchRating[] = ['velocity', 'stuff', 'movement', 'control', 'command', 'stamina']
const KO: Record<PitchRating, string> = { velocity: '구속', stuff: '구위', movement: '무브먼트', control: '제구', command: '커맨드', stamina: '체력' }

export type RatingsTask = { kind: 'ratings'; league: number; from: number; to: number; keys: PitchRating[]; delta: number; limit?: number }
type Line = { ra: number; pa: number; k: number; bb: number; hr: number; gb: number; fb: number; bip: number; h: number }
export type RatingsResult = { league: number; n: number; base: Line; v: Record<string, Line> }

const empty = (): Line => ({ ra: 0, pa: 0, k: 0, bb: 0, hr: 0, gb: 0, fb: 0, bip: 0, h: 0 })
const bump = (key: PitchRating, d: number) => (p: Player): Player => p.position !== 'P' ? p : { ...p, pitch: { ...p.pitch!, [key]: Math.max(1, Math.min(99, p.pitch![key] + d)) } }

function play(mine: TeamGameSide, a: TeamGameSide, league: number, i: number, acc: Line): void {
  const home = i % 2 === 0
  const r = simulateGame({ home: home ? mine : a, away: home ? a : mine, weather: indoor, postseason: false }, createRng(league * 100000 + i))
  acc.ra += home ? r.awayRuns : r.homeRuns
  const opp = new Set([...a.lineup.map(l => l.player.id), ...a.bench.map(p => p.id)])
  for (const [id, l] of Object.entries(r.batting)) {
    if (!opp.has(id)) continue
    acc.pa += l.pa; acc.k += l.k; acc.bb += l.bb; acc.hr += l.hr; acc.h += l.h
    acc.gb += l.gb ?? 0; acc.fb += l.fb ?? 0; acc.bip += (l.gb ?? 0) + (l.ld ?? 0) + (l.fb ?? 0)
  }
}

export function ratingsTask(t: RatingsTask): RatingsResult {
  const l0 = leagueSides(t.league)
  // --limit: 선발 기준 투구 수(감독 한도). 없으면 기본 계획 값
  const withLimit = (s: TeamGameSide): TeamGameSide => t.limit ? { ...s, plan: { ...s.plan, starterPitchLimit: t.limit } } : s
  const h = withLimit(l0.h), a = withLimit(l0.a)
  const sides = t.keys.map(k => mapSide(h, bump(k, t.delta)))
  const base = empty(), v: Record<string, Line> = Object.fromEntries(t.keys.map(k => [k, empty()]))
  for (let i = t.from; i < t.to; i++) {
    play(h, a, t.league, i, base)
    t.keys.forEach((k, j) => play(sides[j], a, t.league, i, v[k]))
  }
  return { league: t.league, n: t.to - t.from, base, v }
}

export async function runRatings(o: Opts, pool: Pool): Promise<void> {
  const keys = (list(o, 'only') as PitchRating[] | undefined) ?? KEYS
  const leagues = num(o, 'leagues', 48), games = num(o, 'games', 200), delta = num(o, 'delta', 10), chunk = num(o, 'chunk', 100), limit = o.limit ? Number(o.limit) : undefined, t0 = performance.now()
  const tasks: RatingsTask[] = []
  for (let l = 0; l < leagues; l++) for (let from = 0; from < games; from += chunk) tasks.push({ kind: 'ratings', league: l, from, to: Math.min(games, from + chunk), keys, delta, limit })
  const res = await pool.run<RatingsResult>(tasks)
  const sum = (ls: Line[]) => ls.reduce((x, y) => Object.fromEntries(Object.keys(x).map(k => [k, x[k as keyof Line] + y[k as keyof Line]])) as Line, empty())
  const base = sum(res.map(r => r.base))
  const pct = (a: number, b: number) => (100 * a / b).toFixed(1)
  const rows = [['능력치', `+${delta} 실점/경기`, '±2σ', '삼진%', '볼넷%', '홈런%', '피안타율*', '땅볼%'],
    ['(기본)', (base.ra / (leagues * games)).toFixed(3), '', pct(base.k, base.pa), pct(base.bb, base.pa), pct(base.hr, base.pa), (base.h / (base.pa - base.bb)).toFixed(3), pct(base.gb, base.bip)]]
  for (const k of keys) {
    // 리그마다 짝 차이 하나(경기당 실점 변화)를 표본으로 구간을 낸다
    const per = Array.from({ length: leagues }, (_, l) => { const rs = res.filter(r => r.league === l); return rs.reduce((s, r) => s + r.v[k].ra - r.base.ra, 0) / games })
    const { mean, se } = meanSe(per), s = sum(res.map(r => r.v[k]))
    rows.push([`${KO[k]}(${k})`, f(mean), (2 * se).toFixed(3), pct(s.k, s.pa), pct(s.bb, s.pa), pct(s.hr, s.pa), (s.h / (s.pa - s.bb)).toFixed(3), pct(s.gb, s.bip)])
  }
  console.log(table(rows))
  console.log(`\n리그 ${leagues}개 × ${games}경기 × ${keys.length + 1}팀 · ${sec(performance.now() - t0)}`)
  console.log('* 피안타율은 근사(안타 ÷ (타석 − 볼넷))')
}
