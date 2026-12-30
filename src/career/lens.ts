import { earnedRuns } from '../sim/game'
import { WOBA_MILLI } from '../sim/woba'
import { clamp } from '../util'
import { frontOf, managerOf, type Era } from './staff'
import type { StatLine, World } from './world'
import type { Position } from '../sim/types'

/** 성적을 보는 눈. 전통형(classic)·분업형(specialist)·분석형(analytic). 없으면 중립 점수(metrics.ts)를 쓴다 */
export type Lens = Era

export const managerLens = (world: World, teamId: string, pitcher: boolean): Lens => managerOf(world, teamId).style[pitcher ? 'pitching' : 'order']
export const frontLens = (world: World, teamId: string): Lens => {
  const style = frontOf(world, teamId).style
  return style === 'data' ? 'analytic' : style === 'traditional' ? 'classic' : 'specialist'
}

/** 운 보정(기대 성적)을 믿는 정도 */
export const LENS_LUCK: Record<Lens, number> = { classic: 0.3, specialist: 0.6, analytic: 0.9 }

const div = (a: number, b: number): number => (b ? a / b : 0)
const n = (x: number | undefined): number => x ?? 0

/** 지표 값. 선수와 리그 합계에 같은 식을 쓴다 */
export function lensValues(s: StatLine) {
  const b = s.bat, p = s.pitch
  const obp = div(b.h + b.bb + b.hbp, b.ab + b.bb + b.hbp + b.sf), slg = div(b.h + b.d + 2 * b.t + 3 * b.hr, b.ab)
  const fld = Object.values(s.fld ?? {}).reduce((a, l) => ({ oae: a.oae + l.out - l.xo, opp: a.opp + l.opp }), { oae: 0, opp: 0 })
  return {
    avg: div(b.h, b.ab), hr: div(b.hr, b.pa), rbi: div(b.rbi, b.pa), obp, slg, ops: obp + slg,
    errg: div(n(b.e), s.g), fpct: s.field ? 1 - n(b.e) / s.field : 0, oaa: div(fld.oae, fld.opp),
    sb: div(n(b.sb), b.pa), cs: div(n(b.cs), b.pa), sbp: div(n(b.sb), n(b.sb) + n(b.cs)), xbt: div(n(b.xb), n(b.xbo)),
    bsr: div(0.2 * n(b.sb) - 0.4 * n(b.cs) + 0.2 * n(b.xb) - 0.08 * n(b.xbo) - 0.4 * n(b.oob), b.pa),
    era: div(earnedRuns(p) * 27, p.outs), k9: div(p.k * 27, p.outs), whip: div((p.h + p.bb) * 3, p.outs),
    kbb: div(p.k, Math.max(1, p.bb)), kbbp: div(p.k - p.bb, p.bf),
  }
}
export type LensKey = keyof ReturnType<typeof lensValues>

/** 리그 평균이 없는 예전 저장이나 표본이 적을 때 쓰는 값 */
export const LENS_DEFAULT: Record<LensKey, number> = {
  avg: 0.248, hr: 0.03, rbi: 0.112, obp: 0.317, slg: 0.405, ops: 0.722, errg: 0.09, fpct: 0.97, oaa: 0,
  sb: 0.018, cs: 0.005, sbp: 0.77, xbt: 0.42, bsr: 0.001, era: 4.3, k9: 8.5, whip: 1.32, kbb: 2.6, kbbp: 0.135,
}
/** 선수 사이의 표준편차 */
const SD: Record<LensKey, number> = {
  avg: 0.032, hr: 0.016, rbi: 0.035, obp: 0.038, slg: 0.075, ops: 0.105, errg: 0.07, fpct: 0.015, oaa: 0.025,
  sb: 0.022, cs: 0.007, sbp: 0.14, xbt: 0.12, bsr: 0.007, era: 1.2, k9: 2, whip: 0.22, kbb: 1.3, kbbp: 0.065,
}
/** 낮을수록 좋은 지표 */
const LOWER = new Set<LensKey>(['errg', 'cs', 'era', 'whip'])

type Mix = [LensKey, number][]
const BAT: Record<Lens, Mix> = {
  classic: [['avg', 0.5], ['hr', 0.3], ['rbi', 0.2]],
  specialist: [['ops', 0.5], ['obp', 0.3], ['slg', 0.2]],
  analytic: [], // wOBA 하나
}
const FIELD: Record<Lens, Mix> = { classic: [['fpct', 0.6], ['errg', 0.4]], specialist: [['fpct', 0.4], ['oaa', 0.6]], analytic: [['oaa', 1]] }
const RUN: Record<Lens, Mix> = { classic: [['sb', 0.6], ['cs', 0.4]], specialist: [['sbp', 0.5], ['xbt', 0.5]], analytic: [['bsr', 0.6], ['xbt', 0.4]] }

/** 포지션별 타격·수비·주루 비중 */
export const POS_MIX: Record<string, [number, number, number]> = {
  C: [55, 40, 5], SS: [55, 35, 10], CF: [55, 30, 15], '2B': [60, 30, 10], '3B': [65, 27, 8],
  LF: [75, 15, 10], RF: [75, 15, 10], '1B': [82, 13, 5], DH: [92, 0, 8],
}

/** 표준편차 1만큼 잘한 선수의 점수. 중립 점수의 분포와 맞춘 값 */
const HIT_SD_POINTS: Record<Lens, number> = { classic: 3.15, specialist: 2.85, analytic: 2.7 }
const PITCH_SD_POINTS: Record<Lens, number> = { classic: 2.6, specialist: 2.45, analytic: 2.45 }

type Lg = { woba: number; m?: Partial<Record<LensKey, number>> }

function part(mix: Mix, v: ReturnType<typeof lensValues>, lg: Lg, confidence: (k: LensKey) => number): number {
  return mix.reduce((sum, [k, w]) => sum + w * confidence(k) * clamp((v[k] - (lg.m?.[k] ?? LENS_DEFAULT[k])) / SD[k], -2.5, 2.5) * (LOWER.has(k) ? -1 : 1), 0)
}

/** 맞은 타구의 질로 고친 평균자책점(xERA) */
export function expectedEra(s: StatLine): number {
  const p = s.pitch, gap = p.bf ? (n(p.xw) - n(p.ww)) / WOBA_MILLI / p.bf : 0 // 양수면 실제보다 더 맞았어야 했다
  return Math.max(0, lensValues(s).era + gap * 30)
}

/** 타격 지표만으로 매긴 점수. 타격 성적을 읽어 주는 문장의 좋고 나쁨은 그 숫자들로만 정한다 */
export function lensBatting(lens: Lens, s: StatLine, lg: Lg, woba: number): number {
  if (!s.bat.pa) return 0
  const bat = lens === 'analytic' ? clamp((woba - lg.woba) / 0.04, -2.5, 2.5) : part(BAT[lens], lensValues(s), lg, () => 1)
  return clamp(bat * HIT_SD_POINTS[lens], -4, 4)
}

/** 타자 점수(−4~4). woba는 metrics.ts의 식으로 계산해 넘긴다 */
export function lensHitter(lens: Lens, s: StatLine, lg: Lg, position: Position, woba: number): number {
  const b = s.bat
  if (!b.pa) return 0
  const v = lensValues(s), opp = Object.values(s.fld ?? {}).reduce((a, l) => a + l.opp, 0)
  const confidence = (k: LensKey) => k === 'fpct' || k === 'errg' ? Math.min(1, s.field / 100) : k === 'oaa' ? Math.min(1, opp / 100)
    : k === 'sbp' ? Math.min(1, (n(b.sb) + n(b.cs)) / 15) : k === 'xbt' ? Math.min(1, n(b.xbo) / 30) : 1
  const bat = lens === 'analytic' ? clamp((woba - lg.woba) / 0.04, -2.5, 2.5) : part(BAT[lens], v, lg, confidence)
  const [hit, field, run] = POS_MIX[position] ?? POS_MIX.DH
  const total = (hit * bat + field * part(FIELD[lens], v, lg, confidence) + run * part(RUN[lens], v, lg, confidence)) / Math.hypot(hit, field, run)
  const rab = n(b.rab)
  const clutch = rab ? clamp((n(b.rh) / rab - div(b.h, b.ab)) * 4, -0.4, 0.4) * Math.min(1, rab / 100) : 0
  return clamp(total * HIT_SD_POINTS[lens] + clutch, -4, 4)
}

/** 투수 점수(−4~4). fip은 metrics.ts의 식으로 계산해 넘긴다. starter면 이닝 소화와 승, 불펜이면 물려받은 주자를 본다 */
export function lensPitcher(lens: Lens, s: StatLine, lg: Lg, fip: number, lgFip: number, starter: boolean): number {
  const p = s.pitch
  if (!p.outs) return 0
  const v = lensValues(s), z = (value: number, mean: number, sd: number) => clamp((value - mean) / sd, -2.5, 2.5)
  const era = -z(v.era, lg.m?.era ?? LENS_DEFAULT.era, SD.era)
  const k = z(v.k9, lg.m?.k9 ?? LENS_DEFAULT.k9, SD.k9)
  const one = (key: LensKey) => part([[key, 1]], v, lg, () => 1)
  let total: number
  if (lens === 'classic') {
    const wins = z(div(p.w, s.gs), 0.35, 0.18) * Math.min(1, s.gs / 10)
    total = starter ? 0.5 * era + 0.3 * k + 0.2 * wins : 0.7 * era + 0.3 * k
  } else if (lens === 'specialist') total = 0.4 * era + 0.35 * one('whip') + 0.25 * one('kbb')
  else {
    const xera = -z(expectedEra(s), lg.m?.era ?? LENS_DEFAULT.era, SD.era)
    total = 0.4 * -z(fip, lgFip, 0.9) + 0.35 * xera + 0.25 * one('kbbp')
  }
  const ir = n(p.ir)
  const extra = starter ? clamp((p.outs / s.gs - 15) / 8, -0.4, 0.4)
    : (ir ? clamp((0.3 - n(p.irs) / ir) * 2, -0.4, 0.4) * Math.min(1, ir / 20) : 0)
      + (lens === 'classic' ? Math.min(0.4, div(p.sv + p.hld, s.g) * 0.8) : 0) // 세이브·홀드는 더해 주기만 한다
  return clamp(total * PITCH_SD_POINTS[lens] + extra, -4, 4)
}
