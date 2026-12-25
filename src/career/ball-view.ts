/**
 * 타석 기록의 물리 엔진 타구값(bl)과 날씨(wx)로 만드는 분석 값: 담장 대비, 환경 기여, 다른 구장이었다면,
 * 배럴·강타, 요약, 구장 적합도, 날씨별, 아쉬운 타구. 기록이 없는 예전 타석은 모두 건너뛴다.
 */
import { MLB_PARKS, fenceAt, type ParkGeometry } from '../data/parks-geometry'
import { parkNameOf } from '../data/ballparks'
import { parkGeometryOf } from '../data/parks-virtual'
import type { Level } from '../data/teams'
import { airDensityRatio, flightOf } from '../sim/physics/flight'
import { AVERAGE_DAY, canHomer, flightIn, isHomer, landingDist, windAlong } from '../sim/physics/park'
import { windOf, type Weather } from '../sim/weather'
import type { Zone } from '../sim/zones'
import type { ScoutRow } from './scout'

export type RowBall = { ev: number; la: number; sa: number; dist: number }
export const ballOf = (r: Pick<ScoutRow, 'bl'>): RowBall | null => (r.bl ? { ev: r.bl[0], la: r.bl[1], sa: r.bl[2], dist: r.bl[3] } : null)
export const hasBall = (r: ScoutRow): boolean => !!r.bl

/** 강타: 타구 속도 95 mph 이상 */
export const isHard = (ev: number): boolean => ev >= 95
/** 배럴(속도·각도 기준): 98 mph 이상이고 발사각이 98 mph에서 26~30°, 1 mph마다 아래로 2°·위로 3° 넓어진다(8~50°에서 멈춤). 엔진 내부의 타구 질 '배럴'과는 기준이 다르다 */
export function isBarrel(ev: number, la: number): boolean {
  if (ev < 98) return false
  const lo = Math.max(8, 26 - 2 * (ev - 98)), hi = Math.min(50, 30 + 3 * (ev - 98))
  return la >= lo && la <= hi
}
/** 발사각으로 본 타구 종류(표시용): 땅볼 <10°, 라인드라이브 10~25°, 뜬공 25~50°, 팝업 >50° */
export const shapeOf = (la: number): 'GB' | 'LD' | 'FB' | 'PU' => (la < 10 ? 'GB' : la < 25 ? 'LD' : la <= 50 ? 'FB' : 'PU')

/** 타석 기록의 날씨. 새 기록은 [기온, 풍속×10, 부는 쪽], 예전 기록은 [기온, 순풍·역풍×10] */
export const weatherOf = (r: Pick<ScoutRow, 'wx'>): Weather => r.wx && r.wx.length >= 3
  ? { tempC: r.wx[0], rain: false, indoor: false, ...windOf(r.wx[1] / 10, r.wx[2]!) }
  : { tempC: r.wx?.[0] ?? 22, windOut: (r.wx?.[1] ?? 0) / 10, rain: false, indoor: false }
export const parkOfRow = (r: Pick<ScoutRow, 'park' | 'lv'>): ParkGeometry => parkGeometryOf(r.park, r.lv as Level)
const zoneOf = (r: ScoutRow): Zone | null => (r.z as Zone | undefined) ?? null

export type Replay = {
  dist: number; hang: number; apex: number           // 비거리(피트, 내야 구역 타구는 내야 깊이까지), 체공(초), 정점(피트)
  wall: { dist: number; height: number }             // 그 방향 담장
  margin: { kind: 'over' | 'below' | 'short' | 'none'; ft: number }   // over 담장 위로 통과한 높이, below 담장 앞에서 담장보다 낮았던 높이 차, short 담장까지 모자란 거리, none 담장에 닿을 수 없는 타구
  homer: boolean
}
/** 기록한 조건(그날 날씨·그 구장)으로 타구를 다시 날려 본다. 공중에 뜬 물리 엔진 타구(비거리 기록이 있는 것)만 */
export function replay(r: ScoutRow): Replay | null {
  const b = ballOf(r), z = zoneOf(r)
  if (!b || !r.wx || !z || !b.dist) return null
  const park = parkOfRow(r), f = flightIn(b, weatherOf(r), park), wall = fenceAt(park, b.sa)
  const ok = canHomer(z)
  const margin: Replay['margin'] = !ok ? { kind: 'none', ft: 0 }
    : f.range <= wall.dist ? { kind: 'short', ft: Math.round(wall.dist - f.range) }
      : f.height(wall.dist) > wall.height ? { kind: 'over', ft: Math.round((f.height(wall.dist) - wall.height) * 10) / 10 }
        : { kind: 'below', ft: Math.round((wall.height - f.height(wall.dist)) * 10) / 10 }
  return { dist: landingDist(f.range, z), hang: Math.round(f.hang * 10) / 10, apex: Math.round(f.apex), wall: { dist: Math.round(wall.dist), height: Math.round(wall.height * 10) / 10 }, margin, homer: ok && isHomer(b, weatherOf(r), park) }
}

/** 비거리에 고도·기온·바람이 더하거나 뺀 피트(기준: 22°C, 해수면, 무풍에서 차례로 켠다). 합이 총 변화와 같다 */
export function envEffect(r: ScoutRow): { alt: number; temp: number; wind: number; total: number; drift: number } | null {
  const b = ballOf(r)
  if (!b || !r.wx || b.la < 8) return null
  const park = parkOfRow(r), w = weatherOf(r)
  const range = (rho: number, wind: number) => flightOf(b.ev, b.la, rho, wind).range
  const rAlt = airDensityRatio(22, park.altitudeM), rAll = airDensityRatio(w.tempC, park.altitudeM)
  const wind = windAlong(w, b.sa)
  const base = range(1, 0), a = range(rAlt, 0), t = range(rAll, 0), all = range(rAll, wind)
  return { alt: a - base, temp: t - a, wind: all - t, total: all - base, drift: r.bl?.[4] ?? 0 }
}

export type OtherPark = { team: string; name: string; dist: number; height: number; homer: boolean }
/** 같은 날 기온·바람에 메이저 30개 구장의 고도·담장을 대입했을 때 홈런이었는가. 홈런 구장이 먼저, 그 안에서는 담장이 가까운 순 */
export function otherParks(r: ScoutRow): OtherPark[] | null {
  const b = ballOf(r), z = zoneOf(r)
  if (!b || !r.wx || !z || !b.dist) return null
  const w = weatherOf(r), ok = canHomer(z)
  return Object.entries(MLB_PARKS).map(([team, p]) => { const f = fenceAt(p, b.sa); return { team, name: parkNameOf(team, 'MLB'), dist: Math.round(f.dist), height: Math.round(f.height * 10) / 10, homer: ok && isHomer(b, w, p) } })
    .sort((x, y) => Number(y.homer) - Number(x.homer) || x.dist - y.dist)
}
export const homerParkCount = (r: ScoutRow): number => otherParks(r)?.filter(p => p.homer).length ?? 0

export type BallSummary = { n: number; ev: number; evMax: number; la: number; hard: number; barrel: number; gb: number; fb: number; hr: number; hrDist: number; hrMax: number }
/** 타구 요약. 비율은 0~1, 홈런 비거리는 홈런 기록이 있을 때만 */
export function ballSummary(rows: ScoutRow[]): BallSummary | null {
  const bs = rows.filter(hasBall)
  if (!bs.length) return null
  let ev = 0, la = 0, hard = 0, barrel = 0, gb = 0, fb = 0, evMax = 0, hr = 0, hd = 0, hm = 0
  for (const r of bs) {
    const [e, l, , d] = r.bl!
    ev += e; la += l; if (isHard(e)) hard++; if (isBarrel(e, l)) barrel++; const s = shapeOf(l); if (s === 'GB') gb++; if (s === 'FB' || s === 'PU') fb++
    evMax = Math.max(evMax, e)
    if (r.o === 'HR') { hr++; hd += d; hm = Math.max(hm, d) }
  }
  const n = bs.length
  return { n, ev: ev / n, evMax, la: la / n, hard: hard / n, barrel: barrel / n, gb: gb / n, fb: fb / n, hr, hrDist: hr ? hd / hr : 0, hrMax: hm }
}

/** 구장 적합도: 내 공중 타구를 메이저 30개 구장에 대입했을 때(평균 날씨) 구장별 기대 홈런 합. 많은 순 */
export function parkFit(rows: ScoutRow[]): { team: string; name: string; hr: number }[] {
  const acc = new Map(Object.keys(MLB_PARKS).map(t => [t, 0]))
  for (const r of rows) {
    const b = ballOf(r), z = zoneOf(r)
    if (!b || !z || !canHomer(z) || b.la < 8) continue
    for (const [t, p] of Object.entries(MLB_PARKS)) if (isHomer(b, AVERAGE_DAY, p)) acc.set(t, acc.get(t)! + 1)
  }
  return [...acc].map(([team, hr]) => ({ team, name: parkNameOf(team, 'MLB'), hr })).sort((a, b) => b.hr - a.hr)
}

export const TEMP_BANDS = ['10°C 이하', '11~20°C', '21~28°C', '29°C 이상'] as const
export const WIND_BANDS = ['역풍', '무풍', '순풍'] as const
const tempBand = (t: number): number => (t <= 10 ? 0 : t <= 20 ? 1 : t <= 28 ? 2 : 3)
const windBand = (w: number): number => (w <= -3 ? 0 : w >= 3 ? 2 : 1)
export type WeatherRow = { label: string; n: number; hr: number; dist: number | null }
/** 기온대·바람별 공중 타구 수, 홈런, 평균 비거리. 표본이 5 미만이면 비거리를 비운다 */
export function weatherTable(rows: ScoutRow[]): { temp: WeatherRow[]; wind: WeatherRow[] } {
  const mk = (labels: readonly string[]) => labels.map(label => ({ label, n: 0, hr: 0, d: 0 }))
  const t = mk(TEMP_BANDS), w = mk(WIND_BANDS)
  for (const r of rows) {
    if (!r.bl || !r.wx || r.bl[1] < 8) continue
    for (const x of [t[tempBand(r.wx[0])], w[windBand(r.wx[1])]]) { x.n++; x.d += r.bl[3]; if (r.o === 'HR') x.hr++ }
  }
  const fin = (a: ReturnType<typeof mk>): WeatherRow[] => a.map(x => ({ label: x.label, n: x.n, hr: x.hr, dist: x.n >= 5 ? x.d / x.n : null }))
  return { temp: fin(t), wind: fin(w) }
}

export type Regret = { row: ScoutRow; parks: number; hard: boolean }
/** 아쉬운 타구: 강타였는데 아웃, 또는 홈런이 아니었지만 다른 구장이면 홈런. 최근 것부터 */
export function regrets(rows: ScoutRow[], limit = 30): Regret[] {
  const out: Regret[] = []
  for (let i = rows.length - 1; i >= 0 && out.length < limit; i--) {
    const r = rows[i]
    if (!r.bl || r.o === 'HR' || r.o === 'K' || r.o === 'BB' || r.o === 'HBP') continue
    const hard = isHard(r.bl[0]) && r.bl[1] <= 50 && r.o === 'OUT', parks = homerParkCount(r)
    if (hard || parks > 0) out.push({ row: r, parks, hard })
  }
  return out
}

type GameBalls = { label: string; y: number; rows: ScoutRow[] }
function gamesWithBalls(rows: ScoutRow[]): GameBalls[] {
  const m = new Map<string, GameBalls>()
  for (const r of rows) {
    if (!r.bl) continue
    const id = `${r.y}:${r.d}:${r.opp}:${r.home}`
    const g = m.get(id) ?? m.set(id, { label: `${r.y} ${r.d + 1}일째`, y: r.y, rows: [] }).get(id)!
    g.rows.push(r)
  }
  return [...m.values()]
}
/** 최근 win경기 이동 평균 타구 속도와 평균 비거리(공중 타구). 경기 순서대로 */
export function ballTrend(rows: ScoutRow[], win: number): { labels: string[]; ev: number[]; dist: number[] } {
  const games = gamesWithBalls(rows), labels: string[] = [], ev: number[] = [], dist: number[] = []
  games.forEach((g, i) => {
    const w = games.slice(Math.max(0, i - win + 1), i + 1).flatMap(x => x.rows), air = w.filter(r => r.bl![3] > 0)
    labels.push(g.label); ev.push(w.reduce((a, r) => a + r.bl![0], 0) / w.length); dist.push(air.length ? air.reduce((a, r) => a + r.bl![3], 0) / air.length : 0)
  })
  return { labels, ev, dist }
}
export type BallBlock = { label: string; games: number; n: number; ev: number; hard: number; dist: number | null; hr: number }
const blockOf = (label: string, games: number, rs: ScoutRow[]): BallBlock => {
  const air = rs.filter(r => r.bl![3] > 0)
  return { label, games, n: rs.length, ev: rs.reduce((a, r) => a + r.bl![0], 0) / rs.length, hard: rs.filter(r => isHard(r.bl![0])).length / rs.length, dist: air.length ? air.reduce((a, r) => a + r.bl![3], 0) / air.length : null, hr: rs.filter(r => r.o === 'HR').length }
}
/** 시즌별과 size경기별 타구 속도·강타 비율·평균 비거리·홈런 */
export function ballBlocks(rows: ScoutRow[], size = 15): { seasons: BallBlock[]; blocks: BallBlock[] } {
  const games = gamesWithBalls(rows), seasons: BallBlock[] = [], blocks: BallBlock[] = []
  for (const y of [...new Set(games.map(g => g.y))]) { const gs = games.filter(g => g.y === y); seasons.push(blockOf(`${y}년`, gs.length, gs.flatMap(g => g.rows))) }
  for (let i = 0; i < games.length; i += size) { const gs = games.slice(i, i + size); blocks.push(blockOf(`${gs[0].label} ~ ${gs.at(-1)!.label}`, gs.length, gs.flatMap(g => g.rows))) }
  return { seasons, blocks }
}
