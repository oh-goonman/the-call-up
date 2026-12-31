import type { Weather } from '../sim/weather'
import type { GameResult } from '../sim/game'
import { PITCH_TYPES } from '../sim/repertoire'
import { WOBA, WOBA_X } from '../sim/woba'
import { teamDisplayName } from '../data/teams'
import { clubKey, type World } from './world'
import { armSlotOf, type ArmSlot } from '../sim/arm-slot'

/**
 * 전력분석팀이 쌓는 내 선수의 타석 기록. 최근 3시즌은 타석·투구 단위로, 그 이전은 구분별 집계로만 남긴다.
 * 내 선수가 관련된 타석만 담고(타자면 내 타석, 투수면 내가 상대한 타석), 용량을 줄이려고 짧은 키와 숫자 배열을 쓴다.
 */
/** 방망이가 나간 공: 헛스윙(2)·파울(3)·인플레이(4) */
export const isSwing = (result: number): boolean => result >= 2 && result <= 4
/** 강하게 맞은 타구 */
export const isHardHit = (q: string | undefined): boolean => q === 'hard' || q === 'barrel'

export type ScoutRow = {
  y: number; d: number; lv: string
  opp: string; park: string; home: 0 | 1          // 상대 구단, 구장(홈팀), 내가 홈인가
  who: string; hand: 'L' | 'R' | 'S'               // 상대 선수와 그 선수의 손(투수는 던지는 손, 타자는 치는 쪽)
  am?: ArmSlot                                     // 내가 타자일 때 상대 투수의 투구폼(예전 기록에는 없다)
  inn: number; outs: number; risp: 0 | 1; on: number
  o: string; bt?: string; q?: string; z?: string; dr?: string; x?: [number, number, number, number]; rbi: number
  wx?: [number, number] | [number, number, number]   // 그날 날씨: [기온(°C), 풍속×10(mph), 부는 쪽(구장 기준 각도)]. 예전 기록은 [기온, 순풍·역풍(windOut×10)]. 실내는 [22, 0]. bl과 함께 쓴다
  bl?: [number, number, number, number, number?]  // 물리 엔진 타구: 타구 속도(mph), 발사각(도), 좌우각(도, 좌측 파울 라인 0~우측 파울 라인 90), 비거리(피트, 0이면 공중에 뜨지 않음), 옆바람에 밀린 거리(피트, +면 우익 쪽, 없으면 0). 예전 기록에는 없다
  fx?: 'E' | 'SF' | 'DP' | 'SH'; fp?: string          // 아웃의 사정(실책·희생플라이·병살·희생번트)과 타구를 처리한 야수의 포지션(복기용, 예전 기록에는 없다)
  bs?: number; ld?: number; sl?: number; en?: 'S' | 'PH' | 'R'; ps?: string   // 주자 배치(1루 1·2루 2·3루 4), 내 팀 기준 점수 차, 상대 타자의 타순·출전 방식·수비 위치(내가 타자면 내 것)
  rl?: 'SP' | 'RP'; pr?: string; cf?: number                                 // 내가 투수일 때 선발·구원과 불펜 보직, 그날의 자신감
  p: number[][]                                    // 투구: [구종 번호, 칸(0~25), 구속×10, 결과 번호, 볼카운트(볼×3+스트라이크)]
}
export const KIND = ['B', 'C', 'S', 'F', 'X', 'H'] as const
/** 한 구분의 집계: 타석, 타수, 안타, 총루타, 볼넷, 사구, 삼진, 홈런, 타점, wOBA 가중합 실제·기대, 기대 안타·총루타, 인플레이 수·강타 수·기대 대상 수 */
/** xhr 기대 홈런, bn·bh 홈런 아닌 인플레이 타구 수와 그 안타 수, xbh 기대 안타 수(BABIP 비교용) */
export type ScoutAgg = { xhr: number; bn: number; bh: number; xbh: number; pa: number; ab: number; h: number; tb: number; bb: number; hbp: number; k: number; hr: number; rbi: number; w: number; xw: number; xh: number; xtb: number; bip: number; hard: number; xn: number }
export const emptyAgg = (): ScoutAgg => ({ xhr: 0, bn: 0, bh: 0, xbh: 0, pa: 0, ab: 0, h: 0, tb: 0, bb: 0, hbp: 0, k: 0, hr: 0, rbi: 0, w: 0, xw: 0, xh: 0, xtb: 0, bip: 0, hard: 0, xn: 0 })
export type ScoutStore = { rows: ScoutRow[]; old?: Record<string, ScoutAgg> }   // old 키: 'team:NYY' 'park:NYY' 'hand:L'

export const W = WOBA
const WX = WOBA_X
const TB: Record<string, number> = { '1B': 1, '2B': 2, '3B': 3, HR: 4 }

export function addRow(a: ScoutAgg, r: Pick<ScoutRow, 'o' | 'x' | 'q' | 'bt' | 'rbi'> & { fx?: ScoutRow['fx'] }): void {
  const hit = r.o in TB, walk = r.o === 'BB' || r.o === 'HBP', sac = r.fx === 'SF' || r.fx === 'SH'   // 희생플라이·희생번트는 타수가 아니다
  a.pa++; a.rbi += r.rbi
  if (!walk && !sac) { a.ab++; if (hit) { a.h++; a.tb += TB[r.o] } }
  if (r.o === 'BB') a.bb++; else if (r.o === 'HBP') a.hbp++; else if (r.o === 'K') a.k++; else if (r.o === 'HR') a.hr++
  a.w += W[r.o] ?? 0
  if (r.x) {
    a.xw += r.x.reduce((s, p, i) => s + p * WX[i], 0); a.xh += r.x[0] + r.x[1] + r.x[2] + r.x[3]; a.xtb += 4 * r.x[0] + r.x[1] + 2 * r.x[2] + 3 * r.x[3]; a.xn++
    a.bip++; if (isHardHit(r.q)) a.hard++
    a.xhr += r.x[0]; if (r.o !== 'HR') { a.bn++; a.xbh += r.x[1] + r.x[2] + r.x[3]; if (r.o in TB) a.bh++ }
  } else { a.xw += W[r.o] ?? 0; if (!walk) { a.xh += hit ? 1 : 0; a.xtb += TB[r.o] ?? 0 } }
}
export const aggOf = (rows: Iterable<ScoutRow>): ScoutAgg => { const a = emptyAgg(); for (const r of rows) addRow(a, r); return a }
export const addAgg = (to: ScoutAgg, from: ScoutAgg): ScoutAgg => { for (const k of Object.keys(to) as (keyof ScoutAgg)[]) to[k] += from[k]; return to }

/** 그날 경기에서 내가 관련된 타석을 기록으로 옮긴다 */
export function recordScout(world: World, result: GameResult, game: { home: string; away: string; level: string; weather?: Weather }): void {
  const me = world.me.playerId, log = result.paLog
  if (!log?.length) return
  const byPa = new Map<number, NonNullable<GameResult['pitchLog']>>()
  for (const e of result.pitchLog ?? []) { const l = byPa.get(e.pa) ?? []; l.push(e); byPa.set(e.pa, l) }
  const home = game.home === world.me.teamId ? 1 : 0, store = (world.me.scout ??= { rows: [] })
  const form = Math.round((world.status[me].form ?? 0) * 10) / 10
  const pen: string | undefined = world.pen?.[clubKey(world.me.teamId, game.level as Parameters<typeof clubKey>[1])]?.roles[me]
  log.forEach((e, i) => {
    if (e.batterId !== me && e.pitcherId !== me) return
    const pitches = byPa.get(i + 1) ?? [], first = pitches[0]
    const who = e.batterId === me ? e.pitcherId : e.batterId, opp = world.players[who]
    const hand: ScoutRow['hand'] = e.batterId === me ? (opp?.throws ?? 'R') : (opp?.bats ?? 'R')
    store.rows.push({
      y: world.year, d: world.dayIndex, lv: game.level, opp: home ? game.away : game.home, park: game.home, home: home as 0 | 1,
      who, hand, ...(e.batterId === me && { am: armSlotOf(opp ?? { id: who }) }), bs: e.bs, ld: e.batterId === me ? e.df : -e.df, sl: e.sl, en: e.en, ps: e.ps, ...(e.pitcherId === me && { rl: e.sp ? 'SP' as const : 'RP' as const, ...(pen && { pr: pen }) }), cf: form,
      inn: first?.inning ?? 1, outs: first?.outs ?? 0, risp: e.risp ? 1 : 0, on: e.on, o: e.o,
      ...(e.fx && { fx: e.fx }), ...(e.fp && { fp: e.fp }), ...(e.bl && { bl: e.bl, ...(game.weather && { wx: (game.weather.indoor ? [22, 0] : game.weather.windMph !== undefined ? [game.weather.tempC, Math.round(game.weather.windMph * 10), game.weather.windDir ?? 45] : [game.weather.tempC, Math.round(game.weather.windOut * 10)]) as ScoutRow['wx'] }) }),
      ...(e.bt && { bt: e.bt }), ...(e.q && { q: e.q }), ...(e.z && { z: e.z, dr: e.dr }), ...(e.x && { x: e.x.map(v => Math.round(v * 1000) / 1000) as ScoutRow['x'] }), rbi: e.rbi,
      p: pitches.map(t => [PITCH_TYPES.indexOf(t.type), t.cell, Math.round(t.mph * 10), KIND.indexOf(t.kind), t.b * 3 + t.s]),
    })
  })
}

/** 해가 바뀔 때: 최근 3시즌(올해 포함)만 상세로 두고 그 이전은 구분별 집계로 접는다 */
export function rollScout(world: World): void {
  const st = world.me.scout
  if (!st) return
  const keep = world.year - 2, old = (st.old ??= {})
  const fold = (key: string, r: ScoutRow) => addRow((old[key] ??= emptyAgg()), r)
  st.rows = st.rows.filter(r => {
    if (r.y >= keep) return true
    fold(`team:${r.opp}`, r); fold(`park:${r.park}`, r); fold(`hand:${r.hand}`, r)
    return false
  })
}

export const teamLabel = (id: string): string => { try { return teamDisplayName(id, 'MLB') } catch { return id } }
