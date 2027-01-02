import { CHALLENGERS, KIND, addAgg, addRow, aggOf, emptyAgg, teamLabel, type ScoutAgg, type ScoutRow } from './scout'
import { dist, speed } from '../units'
import { PITCH_INFO, PITCH_TYPES } from '../sim/repertoire'
import { PEN_NAME } from './pen'
import { DIR_KO, ZONE_KO, type Dir, type Zone } from '../sim/zones'
import { POSITION_KO } from './rules'
import type { World } from './world'
import { pct0, rate } from './metrics'
import { ARM_KO } from '../sim/arm-slot'

/** 분석 화면이 쓰는 계산. 내 선수의 기록만 본다 */
export type Role = 'bat' | 'pit'
export const roleOf = (world: World): Role => (world.players[world.me.playerId].position === 'P' ? 'pit' : 'bat')

/** 표 머리글과 한 줄. 타자는 내 성적, 투수는 내가 허용한 성적이다 */
export const lineHead = (role: Role): string[] => role === 'bat'
  ? ['타석', '타율', '출루율', '장타율', 'wOBA', '기대 타율', '기대 wOBA', '삼진%', '볼넷%', '홈런', '강타%']
  : ['상대 타자', '피안타율', '피출루율', '피장타율', '허용 wOBA', '기대 피안타율', '기대 허용 wOBA', '삼진%', '볼넷%', '피홈런', '강타 허용%']
export function lineOf(a: ScoutAgg): string[] {
  return [String(a.pa), rate(a.h, a.ab), rate(a.h + a.bb + a.hbp, a.pa), rate(a.tb, a.ab), rate(a.w, a.pa), rate(a.xh, a.ab), rate(a.xw, a.pa), pct0(a.k, a.pa), pct0(a.bb, a.pa), String(a.hr), pct0(a.hard, a.bip)]
}
/** 표본이 작을 때 붙이는 표시(타석 수 기준) */
const SMALL = 15
export const thin = (a: ScoutAgg): boolean => a.pa < SMALL

export type Dim = 'team' | 'who' | 'park' | 'hand' | 'inn' | 'risp' | 'outs' | 'home' | 'lv' | 'dir' | 'zone' | 'slot' | 'entry' | 'pos' | 'role' | 'bases' | 'diff' | 'count' | 'form' | 'year' | 'arm'
export const DIM_KO: Record<Dim, string> = { team: '상대 팀', who: '상대 선수', park: '구장', hand: '좌우', inn: '이닝', risp: '주자', outs: '아웃', home: '홈·원정', lv: '레벨', dir: '타구 방향', zone: '타구 구역', slot: '타순', entry: '출전 방식', pos: '수비 위치', role: '보직', bases: '주자 배치', diff: '점수 차', count: '볼카운트', form: '자신감', year: '시즌', arm: '상대 투구폼' }
export const keyOf = (d: Dim, r: ScoutRow): string => d === 'team' ? r.opp : d === 'who' ? r.who : d === 'park' ? r.park : d === 'hand' ? r.hand
  : d === 'inn' ? (r.inn <= 3 ? '1~3회' : r.inn <= 6 ? '4~6회' : '7회 이후') : d === 'risp' ? (r.risp ? '득점권' : r.on ? '주자 있음(득점권 아님)' : '주자 없음')
  : d === 'outs' ? `${r.outs}아웃` : d === 'home' ? (r.home ? '홈' : '원정') : d === 'dir' ? (r.dr ?? '-') : d === 'zone' ? (r.z ?? '-') : d === 'slot' ? (r.sl ? `${r.sl}번` : '-')
  : d === 'entry' ? ({ S: '선발', PH: '대타', R: '교체 투입' }[r.en ?? 'S'] ?? '-') : d === 'pos' ? (r.ps ?? '-') : d === 'role' ? (r.rl === 'SP' ? '선발' : r.rl === 'RP' ? (r.pr ? (PEN_NAME[r.pr as keyof typeof PEN_NAME] ?? '구원') : '구원') : '-')
  : d === 'bases' ? BASES_KO[r.bs ?? 0] : d === 'diff' ? diffKey(r.ld) : d === 'count' ? countKey(r) : d === 'form' ? formKey(r.cf) : d === 'year' ? `${r.y}년` : d === 'arm' ? (r.am ? ARM_KO[r.am] : '-') : r.lv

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
type HeatCell = { n: number; sw: number; wh: number; ip: number; hit: number }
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

/** 복기: 경기 목록과 한 경기의 타석 */
export const gameId = (r: Pick<ScoutRow, 'y' | 'd' | 'opp' | 'home'>): string => `${r.y}:${r.d}:${r.opp}:${r.home}`
export function gamesOf(rows: ScoutRow[], role: Role = 'bat'): { id: string; label: string; n: number }[] {
  const m = new Map<string, { id: string; row: ScoutRow; n: number }>()
  for (const r of rows) { const id = gameId(r); const g = m.get(id) ?? m.set(id, { id, row: r, n: 0 }).get(id)!; g.n++ }
  return [...m.values()].reverse().map(g => ({ id: g.id, n: g.n, label: `${g.row.y} ${g.row.d + 1}일째 · ${g.row.home ? '' : '@'}${teamLabel(g.row.opp)} (${role === 'pit' ? `상대 타자 ${g.n}명` : `${g.n}타석`})` }))
}
/** 타구 속도·각도. 물리 엔진 기록(bl)이 있으면 실제 값(비거리 포함), 예전 기록은 타구 질·종류에서 환산한 표시용 값(같은 타석은 늘 같은 값) */
export function exitOf(r: ScoutRow, salt: number): string | null {
  if (r.bl) { const [ev, la, , d] = r.bl; return `${speed(ev)} · ${la}°${d ? ` · ${dist(d)}` : ''}${r.z ? ` · ${ZONE_KO[r.z as Zone]}` : ''}` }
  if (!r.q || !r.bt) return null
  const base = { weak: 71, medium: 86, hard: 98, barrel: 105 }[r.q] ?? 85, la = { GB: -8, LD: 14, FB: 30, PU: 58 }[r.bt] ?? 10
  const j = (k: number) => (((r.d * 31 + salt * 17 + k * 13 + r.inn * 7) % 7) - 3)
  return `${speed(base + j(1), 0)} · ${la + j(2) * 1.5}°${r.z ? ` · ${ZONE_KO[r.z as Zone]}` : ''}`
}
export function paText(r: ScoutRow): string {
  const NAME: Record<string, string> = { K: '삼진', BB: '볼넷', HBP: '몸에 맞는 공', '1B': '안타', '2B': '2루타', '3B': '3루타', HR: '홈런', OUT: '아웃' }
  return NAME[r.o] ?? r.o
}

const BT_KO: Record<string, string> = { GB: '땅볼', LD: '라인드라이브', FB: '뜬공', PU: '팝업' }
const HIT_KO: Record<string, string> = { '1B': '1루타', '2B': '2루타', '3B': '3루타' }
/** 안타 구역 이름: 야수 정면 구역은 "유격수 쪽"처럼, 갭·선상은 그대로("좌중간", "3유간", "좌익 선상") */
const zoneLabel = (z: Zone): string => (['3B', 'SS', '2B', '1B', 'C', 'LF', 'CF', 'RF'].includes(z) ? `${ZONE_KO[z]} 쪽` : ZONE_KO[z])
/** 구역에서 정면을 맡은 야수 이름(갭·선상은 없음) */
const FRONT_FIELDER: Partial<Record<Zone, string>> = { '3B': '3루수', SS: '유격수', '2B': '2루수', '1B': '1루수', C: '포수', LF: '좌익수', CF: '중견수', RF: '우익수' }

/**
 * 복기에 보이는 타석 결과. 삼진은 루킹·헛스윙으로, 아웃은 처리한 야수와 타구 종류로(실책·병살·희생플라이 포함),
 * 안타는 구역과 루타로, 홈런은 담장 방향으로 나눈다. side는 타자가 선 쪽(좌타·우타)이고 홈런 방향에 쓴다.
 * 예전 기록(처리 야수와 사정이 없는 것)은 구역에서 알 수 있는 만큼만 나눈다.
 */
export function playText(r: ScoutRow, side: 'L' | 'R' = 'R'): string {
  if (r.o === 'K') {
    const last = r.p.at(-1)?.[3]
    return last === KIND.indexOf('C') ? '루킹 삼진' : last === KIND.indexOf('S') ? '헛스윙 삼진' : '삼진'
  }
  if (r.o === 'BB' || r.o === 'HBP') return paText(r)
  const bt = r.bt ? BT_KO[r.bt] : undefined, zone = r.z as Zone | undefined
  if (r.o === 'HR') {
    const toLeft = (r.dr === 'pull') === (side === 'R')   // 우타자가 당기면 좌측, 좌타자가 당기면 우측
    const w = r.dr === 'center' ? '중월' : r.dr === 'pull' || r.dr === 'oppo' ? (toLeft ? '좌월' : '우월') : ''
    return `${w ? w + ' ' : ''}홈런`
  }
  if (r.o in HIT_KO) return `${zone ? zoneLabel(zone) + ' ' : ''}${HIT_KO[r.o]}`
  // 인플레이 아웃·실책 (r.o === 'OUT')
  const fielder = r.fp ? POSITION_KO[r.fp as keyof typeof POSITION_KO] : zone ? FRONT_FIELDER[zone] : undefined
  const where = fielder ?? (zone ? ZONE_KO[zone] : '')
  const play = [where, bt].filter(Boolean).join(' ')
  if (r.fx === 'E') return `${play ? play + ' ' : ''}실책 출루`
  if (r.fx === 'DP') return `${where ? where + ' ' : ''}땅볼 병살타`
  if (r.fx === 'SF') return `${where ? where + ' ' : ''}희생플라이`
  if (r.fx === 'SH') return '희생번트'
  return `${play ? play + ' ' : ''}아웃`
}
export function pitchText(p: number[]): string {
  const kind = { B: '볼', C: '루킹', S: '헛스윙', F: '파울', X: '인플레이', H: '몸에 맞음' }[KIND[p[3]]]
  const base = `${PITCH_INFO[PITCH_TYPES[p[0]]].nameKo} ${speed(p[2] / 10)} · ${p[1] === 25 ? '격자 밖' : `${p[1] + 1}번`} · ${kind}`
  if (p.length <= 5) return base
  const [, , , , , x, z, late, , d] = p
  const where = `${d > 0 ? `존 밖 ${(d / 10).toFixed(1)}cm` : '존 안'}(${x === 0 ? '가운데' : `${x < 0 ? '왼쪽' : '오른쪽'} ${Math.abs(x)}cm`}, 높이 ${z}cm)`
  const timing = late === 999 ? '' : ` · 타이밍 ${late === 0 ? '정확' : `${Math.abs(late)}ms ${late > 0 ? '늦음' : '빠름'}`}`
  return `${base} · ${where}${timing}`
}

/** 내가 건 챌린지(타자 또는 투수)의 수와 성공, 존 밖인데 스트라이크가 된 공의 수와 존에서 벗어난 평균 거리(cm). 근거값이 없는 예전 기록은 빠진다 */
export function callSummary(rows: ScoutRow[], role: Role): { ch: number; ok: number; zs: number; cm: number } {
  const who = role === 'bat' ? 0 : 2
  let ch = 0, ok = 0, zs = 0, cm = 0
  for (const r of rows) for (const p of r.p) {
    if (p.length <= 5) continue
    if (p[8] && Math.floor((p[8] - 1) / 2) === who) { ch++; if (p[8] % 2 === 0) ok++ }
    if (KIND[p[3]] === 'C' && p[9] > 0) { zs++; cm += p[9] / 10 }
  }
  return { ch, ok, zs, cm: zs ? cm / zs : 0 }
}

/** 그 공에 건 ABS 챌린지 한 줄. 없으면 null */
export function challengeText(p: number[]): string | null {
  const code = p[8]
  if (!code) return null
  const who = { batter: '타자', catcher: '포수', pitcher: '투수' }[CHALLENGERS[Math.floor((code - 1) / 2)]], success = code % 2 === 0
  // 타자는 스트라이크에, 배터리는 볼에 건다. 공 결과(p[3])는 챌린지 뒤의 판정이다
  const from = who === '타자' ? '스트라이크' : '볼', to = who === '타자' ? '볼' : '스트라이크', d = p[9] / 10
  const where = d > 0 ? `존 밖 ${d.toFixed(1)}cm` : `존에 ${(-d).toFixed(1)}cm 걸침`
  return `${who} 챌린지 ${success ? `성공: ${from} → ${to}` : `실패: ${from} 유지`} (${where})`
}
