import type { GameResult } from '../sim/game'
import { PITCH_TYPES, type PitchType } from '../sim/repertoire'
import { teamDisplayName } from '../data/teams'
import type { World } from './world'

/**
 * 전력분석팀이 쌓는 내 선수의 타석 기록. 최근 3시즌은 타석·투구 단위로, 그 이전은 구분별 집계로만 남긴다.
 * 내 선수가 관련된 타석만 담고(타자면 내 타석, 투수면 내가 상대한 타석), 용량을 줄이려고 짧은 키와 숫자 배열을 쓴다.
 */
export type ScoutRow = {
  y: number; d: number; lv: string
  opp: string; park: string; home: 0 | 1          // 상대 구단, 구장(홈팀), 내가 홈인가
  who: string; hand: 'L' | 'R' | 'S'               // 상대 선수와 그 선수의 손(투수는 던지는 손, 타자는 치는 쪽)
  inn: number; outs: number; risp: 0 | 1; on: number
  o: string; bt?: string; q?: string; z?: string; dr?: string; x?: [number, number, number, number]; rbi: number
  p: number[][]                                    // 투구: [구종 번호, 칸(0~25), 구속×10, 결과 번호, 볼카운트(볼×3+스트라이크)]
}
export const KIND = ['B', 'C', 'S', 'F', 'X', 'H'] as const
/** 한 구분의 집계: 타석, 타수, 안타, 총루타, 볼넷, 사구, 삼진, 홈런, 타점, wOBA 가중합 실제·기대, 기대 안타·총루타, 인플레이 수·강타 수·기대 대상 수 */
export type ScoutAgg = { pa: number; ab: number; h: number; tb: number; bb: number; hbp: number; k: number; hr: number; rbi: number; w: number; xw: number; xh: number; xtb: number; bip: number; hard: number; xn: number }
export const emptyAgg = (): ScoutAgg => ({ pa: 0, ab: 0, h: 0, tb: 0, bb: 0, hbp: 0, k: 0, hr: 0, rbi: 0, w: 0, xw: 0, xh: 0, xtb: 0, bip: 0, hard: 0, xn: 0 })
export type ScoutStore = { rows: ScoutRow[]; old?: Record<string, ScoutAgg> }   // old 키: 'team:NYY' 'park:NYY' 'hand:L'

const W: Record<string, number> = { BB: 0.69, HBP: 0.72, '1B': 0.88, '2B': 1.25, '3B': 1.58, HR: 2.04 }
const WX = [2.04, 0.88, 1.25, 1.58]
const TB: Record<string, number> = { '1B': 1, '2B': 2, '3B': 3, HR: 4 }

export function addRow(a: ScoutAgg, r: Pick<ScoutRow, 'o' | 'x' | 'q' | 'bt' | 'rbi'>): void {
  const hit = r.o in TB, walk = r.o === 'BB' || r.o === 'HBP'
  a.pa++; a.rbi += r.rbi
  if (!walk) { a.ab++; if (hit) { a.h++; a.tb += TB[r.o] } }
  if (r.o === 'BB') a.bb++; else if (r.o === 'HBP') a.hbp++; else if (r.o === 'K') a.k++; else if (r.o === 'HR') a.hr++
  a.w += W[r.o] ?? 0
  if (r.x) {
    a.xw += r.x.reduce((s, p, i) => s + p * WX[i], 0); a.xh += r.x[0] + r.x[1] + r.x[2] + r.x[3]; a.xtb += 4 * r.x[0] + r.x[1] + 2 * r.x[2] + 3 * r.x[3]; a.xn++
    a.bip++; if (r.q === 'hard' || r.q === 'barrel') a.hard++
  } else { a.xw += W[r.o] ?? 0; if (!walk) { a.xh += hit ? 1 : 0; a.xtb += TB[r.o] ?? 0 } }
}
export const aggOf = (rows: Iterable<ScoutRow>): ScoutAgg => { const a = emptyAgg(); for (const r of rows) addRow(a, r); return a }
export const addAgg = (to: ScoutAgg, from: ScoutAgg): ScoutAgg => { for (const k of Object.keys(to) as (keyof ScoutAgg)[]) to[k] += from[k]; return to }

/** 그날 경기에서 내가 관련된 타석을 기록으로 옮긴다 */
export function recordScout(world: World, result: GameResult, game: { home: string; away: string; level: string }): void {
  const me = world.me.playerId, log = result.paLog
  if (!log?.length) return
  const byPa = new Map<number, NonNullable<GameResult['pitchLog']>>()
  for (const e of result.pitchLog ?? []) { const l = byPa.get(e.pa) ?? []; l.push(e); byPa.set(e.pa, l) }
  const home = game.home === world.me.teamId ? 1 : 0, store = (world.me.scout ??= { rows: [] })
  log.forEach((e, i) => {
    if (e.batterId !== me && e.pitcherId !== me) return
    const pitches = byPa.get(i + 1) ?? [], first = pitches[0]
    const who = e.batterId === me ? e.pitcherId : e.batterId, opp = world.players[who]
    const hand: ScoutRow['hand'] = e.batterId === me ? (opp?.throws ?? 'R') : (opp?.bats ?? 'R')
    store.rows.push({
      y: world.year, d: world.dayIndex, lv: game.level, opp: home ? game.away : game.home, park: game.home, home: home as 0 | 1,
      who, hand, inn: first?.inning ?? 1, outs: first?.outs ?? 0, risp: e.risp ? 1 : 0, on: e.on, o: e.o,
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

export const typeName = (i: number): PitchType => PITCH_TYPES[i]
export const teamLabel = (id: string): string => { try { return teamDisplayName(id, 'MLB') } catch { return id } }
