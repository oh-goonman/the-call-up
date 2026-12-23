import { aggOf, W, type ScoutAgg, type ScoutRow } from './scout'
import { gameId, roleOf, type Dim, type Role } from './scout-view'
import { keyOf } from './scout-view'
import type { StatLine, World } from './world'

/** 분석 보고서 구역별 계산. 화면 없이 숫자만 만든다(표시는 화면이 한다) */

// ---------- 필터 ----------
export type FilterSpec = {
  dims?: Partial<Record<Dim, string[]>>   // 구분별로 고른 값(키는 scout-view의 keyOf와 같다). 여러 개면 그중 하나
  from?: number; to?: number               // 기간(연×1000+일째, 양 끝 포함)
  lastGames?: number                       // 가장 최근 N경기
}
const absOf = (r: Pick<ScoutRow, 'y' | 'd'>) => r.y * 1000 + r.d
export function filterRows(rows: ScoutRow[], spec: FilterSpec = {}): ScoutRow[] {
  let out = rows
  if (spec.from !== undefined || spec.to !== undefined) out = out.filter(r => (spec.from === undefined || absOf(r) >= spec.from) && (spec.to === undefined || absOf(r) <= spec.to))
  for (const [d, vals] of Object.entries(spec.dims ?? {}) as [Dim, string[]][]) if (vals?.length) out = out.filter(r => vals.includes(keyOf(d, r)))
  if (spec.lastGames !== undefined) {
    const ids: string[] = []
    for (const r of out) { const id = gameId(r); if (ids.at(-1) !== id && !ids.includes(id)) ids.push(id) }
    const keep = new Set(ids.slice(-spec.lastGames))
    out = out.filter(r => keep.has(gameId(r)))
  }
  return out
}

// ---------- 경기별 집계 ----------
export type GameAgg = { id: string; y: number; d: number; opp: string; home: 0 | 1; agg: ScoutAgg }
/** 경기 순서대로 경기별 집계(타자는 내 타석, 투수는 내가 상대한 타석) */
export function perGame(rows: ScoutRow[]): GameAgg[] {
  const byId = new Map<string, ScoutRow[]>()
  for (const r of rows) { const l = byId.get(gameId(r)) ?? []; l.push(r); byId.set(gameId(r), l) }
  return [...byId].map(([id, rs]) => ({ id, y: rs[0].y, d: rs[0].d, opp: rs[0].opp, home: rs[0].home, agg: aggOf(rs) })).sort((a, b) => a.y - b.y || a.d - b.d)
}
/** 타석당 wOBA 값(실제) */
export const wobaOf = (a: ScoutAgg): number => (a.pa ? a.w / a.pa : 0)
export const xwobaOf = (a: ScoutAgg): number => (a.pa ? a.xw / a.pa : 0)

// ---------- 성적 추세 ----------
export type TrendPoint = { i: number; label: string; woba: number; pa: number }
/** 최근 window경기 이동 평균(타석당 wOBA). 표본이 minPa 미만인 지점은 빼지 않고 pa로 알려 준다 */
export function rolling(games: GameAgg[], window = 10, metric: 'w' | 'xw' = 'w'): TrendPoint[] {
  return games.map((g, i) => {
    const w = games.slice(Math.max(0, i - window + 1), i + 1), n = w.reduce((s, x) => s + x.agg.pa, 0), sum = w.reduce((s, x) => s + x.agg[metric], 0)
    return { i, label: `${g.y} ${g.d + 1}일째`, woba: n ? sum / n : 0, pa: n }
  })
}
export type Block = { from: string; to: string; games: number; pa: number; woba: number; xwoba: number; avg: number }
/** size경기씩 끊은 기간별 성적(마지막 묶음은 모자랄 수 있다) */
export function blocks(games: GameAgg[], size = 15): Block[] {
  const out: Block[] = []
  for (let i = 0; i < games.length; i += size) {
    const g = games.slice(i, i + size), a = aggOf([])
    for (const x of g) for (const k of Object.keys(a) as (keyof ScoutAgg)[]) a[k] += x.agg[k]
    out.push({ from: `${g[0].y} ${g[0].d + 1}일째`, to: `${g.at(-1)!.y} ${g.at(-1)!.d + 1}일째`, games: g.length, pa: a.pa, woba: wobaOf(a), xwoba: xwobaOf(a), avg: a.ab ? a.h / a.ab : 0 })
  }
  return out
}
export type Segment = { kind: 'hot' | 'cold'; from: number; to: number; woba: number; games: number }
/** 전체 평균보다 delta 이상 좋거나(호조) 나쁜(부진) 이동 평균이 minGames경기 이상 이어진 구간. 투수는 허용 wOBA가 낮을수록 좋다 */
export function segments(points: TrendPoint[], role: Role, delta = 0.04, minGames = 5, minPa = 20): Segment[] {
  const usable = points.filter(p => p.pa >= minPa)
  if (usable.length < minGames) return []
  const mean = usable.reduce((s, p) => s + p.woba * p.pa, 0) / usable.reduce((s, p) => s + p.pa, 0), sign = role === 'pit' ? -1 : 1
  const out: Segment[] = []
  let cur: { kind: 'hot' | 'cold'; from: number; to: number; sum: number } | null = null
  const close = () => { if (cur && cur.to - cur.from + 1 >= minGames) out.push({ kind: cur.kind, from: cur.from, to: cur.to, woba: cur.sum / (cur.to - cur.from + 1), games: cur.to - cur.from + 1 }); cur = null }
  for (const p of points) {
    const d = p.pa >= minPa ? sign * (p.woba - mean) : 0, kind = d >= delta ? 'hot' : d <= -delta ? 'cold' : null
    if (!kind) { close(); continue }
    if (cur && cur.kind === kind) { cur.to = p.i; cur.sum += p.woba } else { close(); cur = { kind, from: p.i, to: p.i, sum: p.woba } }
  }
  close()
  return out
}

// ---------- 성적 일관성 ----------
export type Consistency = { n: number; mean: number; sd: number; min: number; max: number; bins: { lo: number; hi: number; n: number }[]; expectedSd: number; ratio: number; label: string }
/** 경기별 wOBA(타석 minPa 이상인 경기)의 평균·표준편차와 분포. 분포는 0.1 간격 */
export function consistency(games: GameAgg[], minPa = 2, rows?: ScoutRow[]): Consistency {
  const v = games.filter(g => g.agg.pa >= minPa).map(g => wobaOf(g.agg))
  const n = v.length, mean = n ? v.reduce((a, x) => a + x, 0) / n : 0, sd = n > 1 ? Math.sqrt(v.reduce((a, x) => a + (x - mean) ** 2, 0) / (n - 1)) : 0
  const bins = Array.from({ length: 12 }, (_, i) => ({ lo: i * 0.1, hi: (i + 1) * 0.1, n: 0 }))
  for (const x of v) bins[Math.min(11, Math.floor(x / 0.1))].n++
  // 운만으로 생기는 경기별 편차: 타석 하나의 wOBA 값 편차를 경기당 타석 수로 나눈다. 실제 편차가 이보다 크면 기복이 있는 것이다
  const per = (rows ?? []).map(r => W[r.o] ?? 0), pm = per.length ? per.reduce((a, x) => a + x, 0) / per.length : 0
  const pv = per.length > 1 ? per.reduce((a, x) => a + (x - pm) ** 2, 0) / (per.length - 1) : 0
  const avgPa = games.length ? games.reduce((a, g) => a + g.agg.pa, 0) / games.length : 0, expectedSd = avgPa > 0 ? Math.sqrt(pv / avgPa) : 0, ratio = expectedSd ? sd / expectedSd : 0
  const label = !rows || n < 10 ? '표본 부족' : ratio < 0.85 ? '매우 꾸준함' : ratio <= 1.15 ? '운으로 생기는 편차 수준' : ratio <= 1.4 ? '기복이 있는 편' : '기복이 큼'
  return { n, mean, sd, min: n ? Math.min(...v) : 0, max: n ? Math.max(...v) : 0, bins, expectedSd, ratio, label }
}

// ---------- 운 변동성 ----------
export type LuckRow = { label: string; actual: number; expected: number; diff: number; unit: 'rate' | 'count' }
/** 기대 대비 실제. 타자는 실제가 기대보다 낮으면 불운, 투수는 실제가 기대보다 높으면 불운(diff = 실제 − 기대) */
export function luckRows(a: ScoutAgg): LuckRow[] {
  const rate = (label: string, actual: number, expected: number): LuckRow => ({ label, actual, expected, diff: actual - expected, unit: 'rate' })
  return [
    rate('타율', a.ab ? a.h / a.ab : 0, a.ab ? a.xh / a.ab : 0),
    rate('장타율', a.ab ? a.tb / a.ab : 0, a.ab ? a.xtb / a.ab : 0),
    rate('wOBA', wobaOf(a), xwobaOf(a)),
    rate('인플레이 타구 타율(BABIP)', a.bn ? a.bh / a.bn : 0, a.bn ? a.xbh / a.bn : 0),
    { label: '홈런', actual: a.hr, expected: a.xhr, diff: a.hr - a.xhr, unit: 'count' },
  ]
}

// ---------- 상대적 경쟁력 ----------
export type Compare = { label: string; value: number; league: number; team: number; pos: number; pctLeague: number; pctPos: number; better: 'high' | 'low'; n: number }
type Metric = { label: string; better: 'high' | 'low'; of: (s: StatLine) => number | null }
const woba = (b: StatLine['bat']): number => { const s = b.h - b.d - b.t - b.hr; return b.pa ? (0.69 * b.bb + 0.72 * b.hbp + 0.88 * s + 1.25 * b.d + 1.58 * b.t + 2.04 * b.hr) / b.pa : 0 }
const BAT: Metric[] = [
  { label: 'wOBA', better: 'high', of: s => woba(s.bat) },
  { label: '출루율', better: 'high', of: s => (s.bat.pa ? (s.bat.h + s.bat.bb + s.bat.hbp) / s.bat.pa : 0) },
  { label: '순수 장타율(ISO)', better: 'high', of: s => (s.bat.ab ? (s.bat.d + 2 * s.bat.t + 3 * s.bat.hr) / s.bat.ab : 0) },
  { label: '볼넷%', better: 'high', of: s => (s.bat.pa ? s.bat.bb / s.bat.pa : 0) },
  { label: '삼진%', better: 'low', of: s => (s.bat.pa ? s.bat.k / s.bat.pa : 0) },
  { label: '홈런%', better: 'high', of: s => (s.bat.pa ? s.bat.hr / s.bat.pa : 0) },
]
const PIT: Metric[] = [
  { label: '삼진%', better: 'high', of: s => (s.pitch.bf ? s.pitch.k / s.pitch.bf : 0) },
  { label: '볼넷%', better: 'low', of: s => (s.pitch.bf ? s.pitch.bb / s.pitch.bf : 0) },
  { label: '피홈런%', better: 'low', of: s => (s.pitch.bf ? s.pitch.hr / s.pitch.bf : 0) },
  { label: '피안타율', better: 'low', of: s => { const ab = s.pitch.bf - s.pitch.bb - s.pitch.hbp; return ab > 0 ? s.pitch.h / ab : 0 } },
  { label: '피출루율', better: 'low', of: s => (s.pitch.bf ? (s.pitch.h + s.pitch.bb + s.pitch.hbp) / s.pitch.bf : 0) },
]
const mean = (v: number[]) => (v.length ? v.reduce((a, x) => a + x, 0) / v.length : 0)
/** 내 성적과 리그·팀·같은 포지션(투수는 선발·구원) 평균, 백분위. 메이저 구단 선수 가운데 타석(타자 상대)이 많은 쪽 40% 이상(투수는 25%)만 모집단 */
export function competitiveness(world: World): { role: Role; group: string; rows: Compare[] } | null {
  const me = world.me.playerId, mine = world.stats[me], role = roleOf(world), isP = role === 'pit'
  if (!mine) return null
  const mlb = Object.entries(world.clubs).filter(([k]) => k.endsWith(':MLB'))
  const volume = (s: StatLine) => (isP ? s.pitch.bf : s.bat.pa)
  const pool = mlb.flatMap(([k, ids]) => ids.map(id => ({ id, team: k.split(':')[0] }))).filter(x => (world.players[x.id].position === 'P') === isP && world.stats[x.id])
  const top = Math.max(1, ...pool.map(x => volume(world.stats[x.id])))
  const qualified = pool.filter(x => volume(world.stats[x.id]) >= top * (isP ? 0.25 : 0.4))
  const sp = (s: StatLine) => s.gs > 0 && s.gs >= s.g * 0.5
  const posOf = (id: string) => (isP ? (sp(world.stats[id]) ? 'SP' : 'RP') : world.players[id].position)
  const myGroup = posOf(me), peers = qualified.filter(x => posOf(x.id) === myGroup), myTeam = qualified.filter(x => x.team === world.me.teamId)
  const rows = (isP ? PIT : BAT).map((m): Compare => {
    const value = m.of(mine) ?? 0, all = qualified.map(x => m.of(world.stats[x.id]) ?? 0), pr = peers.map(x => m.of(world.stats[x.id]) ?? 0)
    const pct = (v: number[]) => (v.length ? (v.filter(x => (m.better === 'high' ? x < value : x > value)).length / v.length) * 100 : 0)
    return { label: m.label, value, league: mean(all), team: mean(myTeam.map(x => m.of(world.stats[x.id]) ?? 0)), pos: mean(pr), pctLeague: pct(all), pctPos: pct(pr), better: m.better, n: all.length }
  })
  return { role, group: isP ? myGroup : world.players[me].position, rows }
}

// ---------- 볼카운트별 투구 ----------
export type CountRow = { count: string; n: number; swing: number; whiff: number; inplay: number }
/** 볼카운트(볼-스트라이크)별 투구 수, 스윙률, 헛스윙률(휘두른 공 중), 인플레이율 */
export function byCount(rows: ScoutRow[]): CountRow[] {
  const m = new Map<string, { n: number; sw: number; wh: number; ip: number }>()
  for (const r of rows) for (const p of r.p) {
    const k = `${Math.floor(p[4] / 3)}-${p[4] % 3}`, x = m.get(k) ?? m.set(k, { n: 0, sw: 0, wh: 0, ip: 0 }).get(k)!
    x.n++; const kind = p[3]; if (kind === 2 || kind === 3 || kind === 4) x.sw++; if (kind === 2) x.wh++; if (kind === 4) x.ip++
  }
  return [...m].map(([count, x]) => ({ count, n: x.n, swing: x.n ? x.sw / x.n : 0, whiff: x.sw ? x.wh / x.sw : 0, inplay: x.n ? x.ip / x.n : 0 })).sort((a, b) => a.count.localeCompare(b.count))
}
