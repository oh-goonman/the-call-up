import { levelStats, statAt, trend } from './perf'
import { DEFAULT_BASE, era, pct0, rate, statScore, woba } from './metrics'
import { sumSeasons } from './world'
import { mean } from '../util'
import { POSITION_KO } from './rules'
import { aggOf, isHardHit, isSwing, KIND, W, type ScoutAgg, type ScoutRow } from './scout'
import { pitchValue } from './pitch-stat'
import { gameId, roleOf, type Dim, type Role } from './scout-view'
import { keyOf } from './scout-view'
import type { StatLine, World } from './world'

/** 분석 보고서 구역별 계산. 화면 없이 숫자만 만든다(표시는 화면이 한다) */

// ---------- 필터 ----------
type FilterSpec = {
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
type GameAgg = { id: string; y: number; d: number; opp: string; home: 0 | 1; agg: ScoutAgg }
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
type TrendPoint = { i: number; label: string; woba: number; pa: number }
/** 최근 window경기 이동 평균(타석당 wOBA). 표본이 minPa 미만인 지점은 빼지 않고 pa로 알려 준다 */
export function rolling(games: GameAgg[], window = 10, metric: 'w' | 'xw' = 'w'): TrendPoint[] {
  return games.map((g, i) => {
    const w = games.slice(Math.max(0, i - window + 1), i + 1), n = w.reduce((s, x) => s + x.agg.pa, 0), sum = w.reduce((s, x) => s + x.agg[metric], 0)
    return { i, label: `${g.y} ${g.d + 1}일째`, woba: n ? sum / n : 0, pa: n }
  })
}
type Block = { from: string; to: string; games: number; pa: number; woba: number; xwoba: number; avg: number }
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
type Segment = { kind: 'hot' | 'cold'; from: number; to: number; woba: number; games: number }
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
type Consistency = { n: number; mean: number; sd: number; min: number; max: number; bins: { lo: number; hi: number; n: number }[]; expectedSd: number; ratio: number; label: string }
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
export function luckRows(a: ScoutAgg, role: Role = 'bat'): LuckRow[] {
  const rate = (label: string, actual: number, expected: number): LuckRow => ({ label, actual, expected, diff: actual - expected, unit: 'rate' })
  const allowed = role === 'pit' ? '피' : ''
  return [
    rate(role === 'pit' ? '피안타율' : '타율', a.ab ? a.h / a.ab : 0, a.ab ? a.xh / a.ab : 0),
    rate(`${allowed}장타율`, a.ab ? a.tb / a.ab : 0, a.ab ? a.xtb / a.ab : 0),
    rate(role === 'pit' ? '허용 wOBA' : 'wOBA', wobaOf(a), xwobaOf(a)),
    rate(role === 'pit' ? '인플레이 피안타율(BABIP)' : '인플레이 타구 타율(BABIP)', a.bn ? a.bh / a.bn : 0, a.bn ? a.xbh / a.bn : 0),
    { label: `${allowed}홈런`, actual: a.hr, expected: a.xhr, diff: a.hr - a.xhr, unit: 'count' },
  ]
}

// ---------- 상대적 경쟁력 ----------
type Compare = { label: string; value: number; league: number; team: number; pos: number; pctLeague: number; pctPos: number; better: 'high' | 'low'; n: number }
type Metric = { label: string; better: 'high' | 'low'; of: (s: StatLine) => number | null }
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
// 비시즌의 소속이 달라져도 마지막으로 뛴 레벨에서 비교한다.
export const reportLevel = (w: World) => w.phase === 'offseason' ? w.played?.[w.me.playerId] ?? w.me.level : w.me.level

function comparison(w: World) {
  const level = reportLevel(w), clubs = Object.entries(w.clubs).filter(([k]) => k.endsWith(':' + level))
  const stats: Record<string, StatLine> = {}
  for (const id of [...clubs.flatMap(([, ids]) => ids), w.me.playerId]) {
    const line = statAt(w, id, level)
    if (line) stats[id] = line
  }
  return { clubs, stats }
}

/** 올해와 과거 기록을 레벨별로 정리한다. 작은 저장에서는 내 구단별 기록이 원본이다. */
export function recentSeasons(w: World) {
  const id = w.me.playerId, pitcher = w.players[id].position === 'P'
  const rows = [w.year, w.year - 1, w.year - 2, w.year - 3].flatMap(year => {
    const a = w.recentYears?.find(x => x.year === year)
    const splits = (w.me.splits ?? []).filter(s => s.year === year)
    const old = splits.length ? splits : w.me.seasons.filter(s => s.year === year)
    const lines = year === w.year ? levelStats(w, id) : a?.lines[id] ?? [...new Set(old.map(s => s.level))].map(level => ({ level, stat: sumSeasons(old.filter(s => s.level === level)) }))
    return lines.map(({ level, stat }) => {
      const base = (year === w.year ? w.lg : a?.lg ?? w.lgPast?.[year])?.[level] ?? DEFAULT_BASE
      const n = pitcher ? stat.pitch.outs : stat.bat.pa
      return { year, level, n, value: pitcher ? era(stat.pitch) : woba(stat.bat), mean: pitcher ? base.era : base.woba, score: n ? statScore(stat, pitcher, base) : null }
    }).filter(r => r.n)
  })
  return { rows, pitcher, ...trend(w, id, reportLevel(w)) }
}

/** 같은 레벨에서 가장 많이 뛴 선수 대비 타자 40%·투수 25% 이상인 선수와 비교한다. */
export function competitiveness(world: World): { role: Role; group: string; rows: Compare[] } | null {
  const { clubs, stats } = comparison(world)
  const me = world.me.playerId, mine = stats[me], role = roleOf(world), isP = role === 'pit'
  if (!mine || !(isP ? mine.pitch.bf : mine.bat.pa)) return null
  const volume = (s: StatLine) => (isP ? s.pitch.bf : s.bat.pa)
  const pool = clubs.flatMap(([k, ids]) => ids.map(id => ({ id, team: k.split(':')[0] }))).filter(x => (world.players[x.id].position === 'P') === isP && stats[x.id])
  const top = Math.max(1, ...pool.map(x => volume(stats[x.id])))
  const qualified = pool.filter(x => volume(stats[x.id]) >= top * (isP ? 0.25 : 0.4))
  const sp = (s: StatLine) => s.gs > 0 && s.gs >= s.g * 0.5
  const posOf = (id: string) => (isP ? (sp(stats[id]) ? 'SP' : 'RP') : world.players[id].position)
  const myGroup = posOf(me), peers = qualified.filter(x => posOf(x.id) === myGroup), myTeam = qualified.filter(x => x.team === world.me.teamId)
  const rows = (isP ? PIT : BAT).map((m): Compare => {
    const value = m.of(mine) ?? 0, all = qualified.map(x => m.of(stats[x.id]) ?? 0), pr = peers.map(x => m.of(stats[x.id]) ?? 0)
    const pct = (v: number[]) => (v.length ? (v.filter(x => (m.better === 'high' ? x < value : x > value)).length / v.length) * 100 : 0)
    return { label: m.label, value, league: mean(all), team: mean(myTeam.map(x => m.of(stats[x.id]) ?? 0)), pos: mean(pr), pctLeague: pct(all), pctPos: pct(pr), better: m.better, n: all.length }
  })
  return { role, group: isP ? myGroup : world.players[me].position, rows }
}

// ---------- 투구 단위 지표(통합 경기력 분석) ----------
type PitchSummary = { pitches: number; swing: number; contact: number; whiff: number; strike: number; mph: number; inplay: number }
/** 투구 전체 요약: 스윙률(투구 대비), 컨택률(스윙 대비), 헛스윙률(스윙 대비), 스트라이크율(투구 대비), 평균 구속, 인플레이율 */
export function pitchSummary(rows: ScoutRow[]): PitchSummary {
  let n = 0, sw = 0, ct = 0, wh = 0, st = 0, mph = 0, ip = 0
  for (const r of rows) for (const p of r.p) { n++; mph += p[2] / 10; if (isSwing(p[3])) sw++; if (p[3] === 3 || p[3] === 4) ct++; if (p[3] === 2) wh++; if (p[3] >= 1 && p[3] <= 4) st++; if (p[3] === 4) ip++ }
  return { pitches: n, swing: n ? sw / n : 0, contact: sw ? ct / sw : 0, whiff: sw ? wh / sw : 0, strike: n ? st / n : 0, mph: n ? mph / n : 0, inplay: n ? ip / n : 0 }
}
/** 타구 유형(땅볼·라인드라이브·뜬공·팝업)과 방향(당김·가운데·밀어침)의 비율, 강타 비율. 타구 수 기준 */
export function shapes(rows: ScoutRow[]): { n: number; type: Record<string, number>; dir: Record<string, number>; hard: number } {
  const type: Record<string, number> = { GB: 0, LD: 0, FB: 0, PU: 0 }, dir: Record<string, number> = { pull: 0, center: 0, oppo: 0 }
  let n = 0, hard = 0
  for (const r of rows) if (r.bt && r.q) { n++; type[r.bt]++; if (r.dr) dir[r.dr]++; if (isHardHit(r.q)) hard++ }
  const norm = (o: Record<string, number>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, n ? v / n : 0]))
  return { n, type: norm(type), dir: norm(dir), hard: n ? hard / n : 0 }
}
type PitchGroup = { label: string; n: number; share: number; mph: number; swing: number; contact: number; whiff: number; strike: number; bip: number; hit: number; rv: number }
const OUTCOMES = new Set(['K', 'BB', 'HBP', '1B', '2B', '3B', 'HR', 'OUT'])
/** 분석 기록의 공 하나의 구종가치(투수 쪽 +). 타석이 끝난 공은 그 타석의 결과로 본다(실책 등은 아웃) */
export const rowPitchValue = (r: ScoutRow, i: number): number => {
  const p = r.p[i], last = i === r.p.length - 1, res = (last && OUTCOMES.has(r.o) ? r.o : 'OUT') as Parameters<typeof pitchValue>[0]['res']
  return pitchValue({ b: Math.floor(p[4] / 3), s: p[4] % 3, kind: KIND[p[3]], res })
}
const SPEED_BUCKETS = ['80 미만', '80~85', '85~90', '90~95', '95 이상']
const speedKey = (mph: number) => SPEED_BUCKETS[mph < 80 ? 0 : mph < 85 ? 1 : mph < 90 ? 2 : mph < 95 ? 3 : 4]
/** 구종별·구속 구간별 투구 지표. types를 주면 그 구종(번호)만 본다. hit은 그 투구로 끝난 인플레이 가운데 안타(홈런 포함) 비율 */
export function pitchGroups(rows: ScoutRow[], by: 'type' | 'speed', label: (t: number) => string, types?: number[]): PitchGroup[] {
  const m = new Map<string, { n: number; mph: number; sw: number; ct: number; wh: number; st: number; bip: number; hit: number; rv: number }>()
  let total = 0
  for (const r of rows) r.p.forEach((p, i) => {
    if (types?.length && !types.includes(p[0])) return
    const key = by === 'type' ? label(p[0]) : speedKey(p[2] / 10), g = m.get(key) ?? m.set(key, { n: 0, mph: 0, sw: 0, ct: 0, wh: 0, st: 0, bip: 0, hit: 0, rv: 0 }).get(key)!
    g.n++; total++; g.mph += p[2] / 10; g.rv += rowPitchValue(r, i)
    if (isSwing(p[3])) g.sw++; if (p[3] === 3 || p[3] === 4) g.ct++; if (p[3] === 2) g.wh++; if (p[3] >= 1 && p[3] <= 4) g.st++
    if (p[3] === 4 && i === r.p.length - 1) { g.bip++; if (['1B', '2B', '3B', 'HR'].includes(r.o)) g.hit++ }
  })
  const order = by === 'speed' ? SPEED_BUCKETS : null
  return [...m].map(([key, g]) => ({ label: key, n: g.n, share: total ? g.n / total : 0, mph: g.mph / g.n, swing: g.n ? g.sw / g.n : 0, contact: g.sw ? g.ct / g.sw : 0, whiff: g.sw ? g.wh / g.sw : 0, strike: g.n ? g.st / g.n : 0, bip: g.bip, hit: g.bip ? g.hit / g.bip : 0, rv: g.rv }))
    .sort((a, b) => (order ? order.indexOf(a.label) - order.indexOf(b.label) : b.n - a.n))
}

// ---------- 비교 대상(리그·팀·같은 포지션) ----------
/** 비교 줄: 시즌 기록 합계로 만든 평균(필터와 무관). 열 순서는 scout-view의 lineHead와 같다 */
export function baselineLine(world: World, who: 'league' | 'team' | 'pos'): string[] | null {
  const me = world.me.playerId, isP = roleOf(world) === 'pit'
  const { clubs, stats } = comparison(world)
  const myPos = world.players[me].position, mySp = (stats[me]?.gs ?? 0) > 0 && (stats[me]?.gs ?? 0) >= (stats[me]?.g ?? 1) * 0.5
  const ids = clubs.filter(([k]) => (who !== 'team' || k.startsWith(`${world.me.teamId}:`))).flatMap(([, v]) => v)
    .filter(id => id !== me && (world.players[id].position === 'P') === isP && stats[id])
    .filter(id => who !== 'pos' || (isP ? ((stats[id].gs > 0 && stats[id].gs >= stats[id].g * 0.5) === mySp) : world.players[id].position === myPos))
  if (!ids.length) return null
  if (!isP) {
    const t = { pa: 0, ab: 0, h: 0, d: 0, tt: 0, hr: 0, bb: 0, hbp: 0, k: 0 }
    for (const id of ids) { const b = stats[id].bat; t.pa += b.pa; t.ab += b.ab; t.h += b.h; t.d += b.d; t.tt += b.t; t.hr += b.hr; t.bb += b.bb; t.hbp += b.hbp; t.k += b.k }
    const s = t.h - t.d - t.tt - t.hr, tb = s + 2 * t.d + 3 * t.tt + 4 * t.hr, w = 0.69 * t.bb + 0.72 * t.hbp + 0.88 * s + 1.25 * t.d + 1.58 * t.tt + 2.04 * t.hr
    return [`${ids.length}명`, rate(t.h, t.ab), rate(t.h + t.bb + t.hbp, t.pa), rate(tb, t.ab), rate(w, t.pa), '-', '-', pct0(t.k, t.pa), pct0(t.bb, t.pa), `${(t.hr / ids.length).toFixed(0)}/인`, '-']
  }
  const t = { bf: 0, h: 0, hr: 0, bb: 0, hbp: 0, k: 0 }
  for (const id of ids) { const p = stats[id].pitch; t.bf += p.bf; t.h += p.h; t.hr += p.hr; t.bb += p.bb; t.hbp += p.hbp; t.k += p.k }
  return [`${ids.length}명`, rate(t.h, t.bf - t.bb - t.hbp), rate(t.h + t.bb + t.hbp, t.bf), '-', '-', '-', '-', pct0(t.k, t.bf), pct0(t.bb, t.bf), `${(t.hr / ids.length).toFixed(0)}/인`, '-']
}

/** 수비 기록 줄(올 시즌, 포지션별): 기회, 아웃, 처리율, 실책, 기대 아웃, 기대 대비, 풋아웃, 보살 */
export function fieldingRows(world: World): (string | number)[][] {
  const fld = statAt(world, world.me.playerId, reportLevel(world))?.fld ?? {}
  return Object.entries(fld).filter(([, l]) => l.opp + l.po + l.a > 0).sort((a, b) => b[1].opp - a[1].opp).map(([pos, l]) => [
    POSITION_KO[pos as keyof typeof POSITION_KO] ?? pos, l.opp, l.out, l.opp ? `${Math.round((l.out / l.opp) * 100)}%` : '-', l.e, l.xo.toFixed(1), `${l.out - l.xo >= 0 ? '+' : ''}${(l.out - l.xo).toFixed(1)}`, l.po, l.a])
}
/** 포수 판정 기록(올 시즌): 존 밖인데 스트라이크가 된 공과 그 평균 거리, 포수로서 건 챌린지. 없으면 null */
export function catcherCalls(world: World): string | null {
  const c = statAt(world, world.me.playerId, reportLevel(world))?.calls
  if (!c || c.zs + c.cch === 0) return null
  return [c.zs ? `존 밖 스트라이크 ${c.zs}개(존에서 평균 ${(c.zd / c.zs).toFixed(1)}cm)` : '', c.cch ? `포수 챌린지 ${c.cch}회 중 성공 ${c.cok}회(${Math.round((c.cok / c.cch) * 100)}%)` : ''].filter(Boolean).join(' · ')
}
/** 주루 줄(올 시즌): 도루, 도루 실패, 성공률, 추가 진루 기회·성공·성공률, 진루사 */
export function runningRow(world: World): (string | number)[] | null {
  const b = statAt(world, world.me.playerId, reportLevel(world))?.bat
  if (!b || b.sb + b.cs + (b.xbo ?? 0) === 0) return null
  return [b.sb, b.cs, b.sb + b.cs ? `${Math.round((b.sb / (b.sb + b.cs)) * 100)}%` : '-', b.xbo ?? 0, b.xb ?? 0, b.xbo ? `${Math.round(((b.xb ?? 0) / b.xbo) * 100)}%` : '-', b.oob ?? 0]
}
