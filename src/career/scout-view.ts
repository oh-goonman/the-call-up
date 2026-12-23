import { KIND, addAgg, addRow, aggOf, emptyAgg, teamLabel, type ScoutAgg, type ScoutRow } from './scout'
import { PITCH_INFO, PITCH_TYPES } from '../sim/repertoire'
import { PEN_NAME } from './pen'
import { CELL_CLASS } from '../sim/pitch'
import { DIR_KO, ZONE_KO, type Dir, type Zone } from '../sim/zones'
import type { World } from './world'

/** 분석 화면이 쓰는 계산. 내 선수의 기록만 본다 */
export type Role = 'bat' | 'pit'
export const roleOf = (world: World): Role => (world.players[world.me.playerId].position === 'P' ? 'pit' : 'bat')

const rate = (a: number, b: number): string => (b ? (a / b).toFixed(3).replace(/^0/, '') : '-')
const pct = (a: number, b: number): string => (b ? `${Math.round((a / b) * 100)}%` : '-')

/** 표 머리글과 한 줄. 타자는 내 성적, 투수는 내가 허용한 성적이다 */
export const lineHead = (role: Role): string[] => role === 'bat'
  ? ['타석', '타율', '출루율', '장타율', 'wOBA', '기대 타율', '기대 wOBA', '삼진%', '볼넷%', '홈런', '강타%']
  : ['상대 타자', '피안타율', '피출루율', '피장타율', '피wOBA', '기대 피안타율', '기대 피wOBA', '삼진%', '볼넷%', '피홈런', '강타 허용%']
export function lineOf(a: ScoutAgg): string[] {
  return [String(a.pa), rate(a.h, a.ab), rate(a.h + a.bb + a.hbp, a.pa), rate(a.tb, a.ab), rate(a.w, a.pa), rate(a.xh, a.ab), rate(a.xw, a.pa), pct(a.k, a.pa), pct(a.bb, a.pa), String(a.hr), pct(a.hard, a.bip)]
}
/** 표본이 작을 때 붙이는 표시(타석 수 기준) */
export const SMALL = 15
export const thin = (a: ScoutAgg): boolean => a.pa < SMALL

export type Dim = 'team' | 'who' | 'park' | 'hand' | 'inn' | 'risp' | 'outs' | 'home' | 'lv' | 'dir' | 'zone' | 'slot' | 'entry' | 'pos' | 'role' | 'bases' | 'diff' | 'count' | 'form' | 'year'
export const DIM_KO: Record<Dim, string> = { team: '상대 팀', who: '상대 선수', park: '구장', hand: '좌우', inn: '이닝', risp: '주자', outs: '아웃', home: '홈·원정', lv: '레벨', dir: '타구 방향', zone: '타구 구역', slot: '타순', entry: '출전 방식', pos: '수비 위치', role: '보직', bases: '주자 배치', diff: '점수 차', count: '볼카운트', form: '자신감', year: '시즌' }
export const keyOf = (d: Dim, r: ScoutRow): string => d === 'team' ? r.opp : d === 'who' ? r.who : d === 'park' ? r.park : d === 'hand' ? r.hand
  : d === 'inn' ? (r.inn <= 3 ? '1~3회' : r.inn <= 6 ? '4~6회' : '7회 이후') : d === 'risp' ? (r.risp ? '득점권' : r.on ? '주자 있음(득점권 아님)' : '주자 없음')
  : d === 'outs' ? `${r.outs}아웃` : d === 'home' ? (r.home ? '홈' : '원정') : d === 'dir' ? (r.dr ?? '-') : d === 'zone' ? (r.z ?? '-') : d === 'slot' ? (r.sl ? `${r.sl}번` : '-')
  : d === 'entry' ? ({ S: '선발', PH: '대타', R: '교체 투입' }[r.en ?? 'S'] ?? '-') : d === 'pos' ? (r.ps ?? '-') : d === 'role' ? (r.rl === 'SP' ? '선발' : r.rl === 'RP' ? (r.pr ? (PEN_NAME[r.pr as keyof typeof PEN_NAME] ?? '구원') : '구원') : '-')
  : d === 'bases' ? BASES_KO[r.bs ?? 0] : d === 'diff' ? diffKey(r.ld) : d === 'count' ? countKey(r) : d === 'form' ? formKey(r.cf) : d === 'year' ? `${r.y}년` : r.lv

const BASES_KO = ['주자 없음', '1루', '2루', '1·2루', '3루', '1·3루', '2·3루', '만루']
const diffKey = (d?: number): string => d === undefined ? '-' : d >= 4 ? '4점 이상 앞섬' : d >= 1 ? '1~3점 앞섬' : d === 0 ? '동점' : d >= -3 ? '1~3점 뒤짐' : '4점 이상 뒤짐'
const countKey = (r: ScoutRow): string => { const c = r.p.at(-1)?.[4]; return c === undefined ? '-' : `${Math.floor(c / 3)}-${c % 3}` } // 타석이 끝난 공을 던지기 전의 볼-스트라이크
const formKey = (f?: number): string => f === undefined ? '-' : f >= 2 ? '호조(자신감 +2 이상)' : f <= -2 ? '부진(자신감 −2 이하)' : '보통'

/** 구분별 집계. 팀·구장·좌우는 3시즌이 지난 기록의 집계(old)도 합친다. 타석 많은 순 */
export function groupBy(world: World, dim: Dim, rows = world.me.scout?.rows ?? []): { key: string; label: string; agg: ScoutAgg }[] {
  const map = new Map<string, ScoutAgg>()
  for (const r of rows) addRow(map.get(keyOf(dim, r)) ?? map.set(keyOf(dim, r), emptyAgg()).get(keyOf(dim, r))!, r)
  if (dim === 'team' || dim === 'park' || dim === 'hand') for (const [k, a] of Object.entries(world.me.scout?.old ?? {})) {
    const [d, key] = k.split(':'); if (d !== dim) continue
    addAgg(map.get(key) ?? map.set(key, emptyAgg()).get(key)!, a)
  }
  const label = (key: string): string => dim === 'team' || dim === 'park' ? teamLabel(key) : dim === 'who' ? (world.players[key]?.name ?? key) : dim === 'hand' ? (key === 'L' ? '좌' : key === 'R' ? '우' : '양') : dim === 'year' ? key : dim === 'dir' ? (DIR_KO[key as Dir] ?? '인플레이 아님') : dim === 'zone' ? (ZONE_KO[key as Zone] ?? '인플레이 아님') : key
  return [...map].map(([key, agg]) => ({ key, label: label(key), agg })).sort((a, b) => b.agg.pa - a.agg.pa)
}

export const seasonsOf = (world: World): number[] => [...new Set((world.me.scout?.rows ?? []).map(r => r.y))].sort((a, b) => b - a)
export const totalOf = (rows: ScoutRow[]): ScoutAgg => aggOf(rows)

/** 5×5 칸별 값. 칸은 0~24, 격자 밖은 별도 */
export type HeatMetric = 'n' | 'whiff' | 'hit'
export const HEAT_KO: Record<HeatMetric, string> = { n: '투구 비중', whiff: '헛스윙률', hit: '인플레이 안타율' }
export type HeatCell = { n: number; sw: number; wh: number; ip: number; hit: number }
export function heatmap(rows: ScoutRow[], type?: number): { cells: HeatCell[]; off: HeatCell; total: number } {
  const cells = Array.from({ length: 25 }, () => ({ n: 0, sw: 0, wh: 0, ip: 0, hit: 0 })), off = { n: 0, sw: 0, wh: 0, ip: 0, hit: 0 }
  let total = 0
  for (const r of rows) r.p.forEach((t, i) => {
    if (type !== undefined && t[0] !== type) return
    const c = t[1] === 25 ? off : cells[t[1]], kind = KIND[t[3]]
    c.n++; total++
    if (kind === 'S' || kind === 'F' || kind === 'X') c.sw++
    if (kind === 'S') c.wh++
    if (kind === 'X') { c.ip++; if (i === r.p.length - 1 && ['1B', '2B', '3B', 'HR'].includes(r.o)) c.hit++ }
  })
  return { cells, off, total }
}
export const heatValue = (c: HeatCell, m: HeatMetric, total: number): number | null =>
  m === 'n' ? (total ? c.n / total : null) : m === 'whiff' ? (c.sw >= 5 ? c.wh / c.sw : null) : (c.ip >= 5 ? c.hit / c.ip : null)

/** 구종별 표: 투구 수, 비중, 평균 구속, 헛스윙률, 존 안 비율, 존 밖 스윙 유도율(타자는 존 밖 스윙률), 마지막 공이었던 타석의 피안타율 */
export function typeRows(rows: ScoutRow[]): string[][] {
  const total = rows.reduce((a, r) => a + r.p.length, 0), out: string[][] = []
  for (let t = 0; t < PITCH_TYPES.length; t++) {
    let n = 0, mph = 0, sw = 0, wh = 0, zone = 0, outN = 0, outSw = 0, ab = 0, h = 0
    for (const r of rows) r.p.forEach((p, i) => {
      if (p[0] !== t) return
      const kind = KIND[p[3]], inZone = CELL_CLASS[p[1]] === 'heart' || CELL_CLASS[p[1]] === 'edge', swung = kind === 'S' || kind === 'F' || kind === 'X'
      n++; mph += p[2] / 10; if (swung) sw++; if (kind === 'S') wh++
      if (inZone) zone++; else { outN++; if (swung) outSw++ }
      if (i === r.p.length - 1 && !['BB', 'HBP'].includes(r.o) && kind === 'X') { ab++; if (['1B', '2B', '3B', 'HR'].includes(r.o)) h++ }
    })
    if (n) out.push([PITCH_INFO[PITCH_TYPES[t]].nameKo, String(n), pct(n, total), (mph / n).toFixed(1), pct(wh, sw), pct(zone, n), pct(outSw, outN), rate(h, ab)])
  }
  return out.sort((a, b) => Number(b[1]) - Number(a[1]))
}
export const TYPE_HEAD = ['구종', '투구', '비중', '평균 구속(mph)', '헛스윙률', '존 안 비율', '존 밖 스윙률', '인플레이 피안타율']

/** 복기: 경기 목록과 한 경기의 타석 */
export type GameKey = { y: number; d: number; opp: string; home: 0 | 1 }
export const gameId = (r: Pick<ScoutRow, 'y' | 'd' | 'opp' | 'home'>): string => `${r.y}:${r.d}:${r.opp}:${r.home}`
export function gamesOf(rows: ScoutRow[]): { id: string; label: string; n: number }[] {
  const m = new Map<string, { id: string; row: ScoutRow; n: number }>()
  for (const r of rows) { const id = gameId(r); const g = m.get(id) ?? m.set(id, { id, row: r, n: 0 }).get(id)!; g.n++ }
  return [...m.values()].reverse().map(g => ({ id: g.id, n: g.n, label: `${g.row.y} ${g.row.d + 1}일째 · ${g.row.home ? '' : '@'}${teamLabel(g.row.opp)} (${g.n}타석)` }))
}
/** 타구 질·종류를 표시용 타구 속도·각도로 환산(경기 계산에는 쓰지 않는다). 같은 타석은 늘 같은 값 */
export function exitOf(r: ScoutRow, salt: number): string | null {
  if (!r.q || !r.bt) return null
  const base = { weak: 71, medium: 86, hard: 98, barrel: 105 }[r.q] ?? 85, la = { GB: -8, LD: 14, FB: 30, PU: 58 }[r.bt] ?? 10
  const j = (k: number) => (((r.d * 31 + salt * 17 + k * 13 + r.inn * 7) % 7) - 3)
  return `${base + j(1)} mph · ${la + j(2) * 1.5}°${r.z ? ` · ${ZONE_KO[r.z as Zone]}` : ''}`
}
export function paText(r: ScoutRow): string {
  const NAME: Record<string, string> = { K: '삼진', BB: '볼넷', HBP: '몸에 맞는 공', '1B': '안타', '2B': '2루타', '3B': '3루타', HR: '홈런', OUT: '아웃' }
  return NAME[r.o] ?? r.o
}
export function pitchText(p: number[]): string {
  const kind = { B: '볼', C: '루킹', S: '헛스윙', F: '파울', X: '인플레이', H: '몸에 맞음' }[KIND[p[3]]]
  return `${PITCH_INFO[PITCH_TYPES[p[0]]].nameKo} ${(p[2] / 10).toFixed(1)} · ${p[1] === 25 ? '격자 밖' : `${p[1] + 1}번`} · ${kind}`
}
