import { earnedRuns, type BattingLine, type FieldLine, type PitchingLine } from '../sim/game'
import { levelStats } from './level-stats'
import { LEVELS, type Level } from '../data/teams'
import { addBatting, addFld, addPitching, emptyStat, type StatLine, type World } from './world'
import { LENS_DEFAULT, lensValues, type LensKey } from './lens'
import { clamp, rate3 } from '../util'

/** 성적에서 계산하는 지표와 평가 점수(−4~4). 레벨 평균과 견준다. */
export type Baseline = { woba: number; era: number; fipc: number; err?: number; oae?: number; m?: Partial<Record<LensKey, number>> }   // err: 수비 기회당 실책, oae: 수비 기회당 기대 대비 아웃(둘 다 예전 저장에는 없다)
export const DEFAULT_BASE = { woba: 0.318, era: 4.3, fipc: 3.15, err: 0.03, oae: 0 }
/** 이만큼 쌓이기 전에는 기본값과 섞는다(타석, 아웃) */
const FULL_PA = 20000, FULL_OUTS = 15000, FULL_CHANCES = 10000
/** 타석당 wOBA 차이를 점수로 옮기는 값(운 보정 analytics.ts도 쓴다). 선수별 기록에 안 잡히는 송구·주루 가치까지 덮어
 *  overall +1당 점수 폭이 투수와 같게 맞춘 값(npm run lab -- ovr) */
export const HIT_CONV = 68

const n = (x: number | undefined): number => x ?? 0
const div = (a: number, b: number): number => (b ? a / b : 0)

const singles = (b: BattingLine) => b.h - b.d - b.t - b.hr
export const totalBases = (b: BattingLine) => b.h + b.d + 2 * b.t + 3 * b.hr
const obpDen = (b: BattingLine) => b.ab + b.bb + b.hbp + b.sf
export const woba = (b: BattingLine): number => div(0.69 * b.bb + 0.72 * b.hbp + 0.89 * singles(b) + 1.27 * b.d + 1.62 * b.t + 2.1 * b.hr, obpDen(b))
const fipCore = (p: PitchingLine) => div(13 * p.hr + 3 * (p.bb + n(p.hbp)) - 2 * p.k, p.outs / 3)
export const fip = (p: PitchingLine, base: Baseline): number => fipCore(p) + base.fipc
export const era = (p: PitchingLine): number => div(earnedRuns(p) * 27, p.outs)
export const isStarter = (s: StatLine): boolean => s.gs * 2 >= s.g && s.gs > 0

/** 수비 아웃 하나가 막는 실점(안타와 아웃의 차이) */
const OUT_RUNS = 0.8
/** 기대 아웃 대비 실제로 잡은 아웃과 수비 기회(실책 포함, 포지션 합) */
export const fieldTotals = (fld: Record<string, FieldLine>): { oae: number; opp: number } =>
  Object.values(fld).reduce((a, l) => ({ oae: a.oae + l.out - l.xo, opp: a.opp + l.opp }), { oae: 0, opp: 0 })

/** 수비 점수: 기대 아웃은 능력치 50 야수 기준이라 레벨 평균(oae)을 빼고, 막은 실점을 타격과 같은 척도(타석당)로 옮긴다. 기회 100까지 줄인다.
 *  수비 능력치 +10이 600타석에 아웃 약 4개라 ±1.5(약 13아웃)까지 둔다 */
export function gloveScore(b: BattingLine, base: Baseline, fld: Record<string, FieldLine>): number {
  const { oae, opp } = fieldTotals(fld)
  return clamp(div((oae - (base.oae ?? 0) * opp) * OUT_RUNS * 1.2, b.pa) * HIT_CONV, -1.5, 1.5) * Math.min(1, opp / 100)
}

/** 타격(wOBA)이 중심이고 주루·득점권·수비를 더한다. 수비 기록이 없는 예전 저장은 실책률(field는 수비 기회)로 본다 */
export function hitterScore(b: BattingLine, base: Baseline, field = 0, fld?: Record<string, FieldLine>): number {
  const bat = (woba(b) - base.woba) * HIT_CONV
  const run = clamp(div(0.2 * n(b.sb) - 0.4 * n(b.cs), b.pa) * 60, -0.5, 0.5)
  const rab = n(b.rab)
  const clutch = rab ? clamp((n(b.rh) / rab - div(b.h, b.ab)) * 4, -0.4, 0.4) * Math.min(1, rab / 100) : 0
  const glove = fld ? gloveScore(b, base, fld)
    : field ? clamp(((base.err ?? DEFAULT_BASE.err) - n(b.e) / field) * 15, -0.4, 0.4) * Math.min(1, field / 100) : 0
  return clamp(bat + run + clutch + glove, -4, 4)
}

/** 선발은 FIP와 실점을 반반에 이닝 소화, 불펜은 FIP 중심에 물려받은 주자 처리를 더한다 */
export function pitcherScore(s: StatLine, base: Baseline): number {
  const p = s.pitch
  if (!p.outs) return 0
  const ir = n(p.ir)
  const stranded = ir ? clamp((0.3 - n(p.irs) / ir) * 2, -0.4, 0.4) * Math.min(1, ir / 20) : 0
  return pitchingGrade(base, fip(p, base), era(p), isStarter(s) ? p.outs / s.gs : 0, stranded)
}

/** 시즌 원본과 최근 경기 요약의 FIP·평균자책점을 같은 척도로 비교한다. */
export function pitchingGrade(base: Baseline, byField: number, byEra: number, outsPerStart: number, stranded = 0): number {
  const byFip = (base.era - byField) * 2.6, byRuns = (base.era - byEra) * 2
  if (outsPerStart) return clamp(0.5 * byFip + 0.5 * byRuns + clamp((outsPerStart - 15) / 8, -0.4, 0.4), -4, 4)
  return clamp(0.7 * byFip + 0.3 * byRuns + stranded, -4, 4)
}

export const statScore = (s: StatLine, pitcher: boolean, base: Baseline): number => (pitcher ? pitcherScore(s, base) : hitterScore(s.bat, base, s.field, s.fld))

/** 지금 시즌 기록으로 잡은 레벨별 평균. 표본이 적을수록 기본값에 가깝다 */
export function levelBaselines(world: World): Record<Level, Baseline> {
  const out = {} as Record<Level, Baseline>
  const rows = new Map(LEVELS.map(l => [l, [] as StatLine[]]))
  const seats: Record<string, Level> = {}
  if (!world.played) for (const [key, ids] of Object.entries(world.clubs)) for (const id of ids) seats[id] = key.split(':')[1] as Level
  for (const id in world.stats) for (const r of levelStats(world, id, seats[id])) rows.get(r.level)!.push(r.stat)
  for (const level of LEVELS) {
    let num = 0, den = 0, outs = 0, runs = 0, core = 0, errors = 0, chances = 0, oae = 0, opp = 0
    const all = emptyStat()
    for (const s of rows.get(level)!) {
      all.g += s.pitch.outs ? 0 : s.g; all.gs += s.gs; all.field += s.field; addBatting(all.bat, s.bat); addPitching(all.pitch, s.pitch)
      if (s.fld) addFld(all, s.fld)
      const b = s.bat, p = s.pitch
      num += 0.69 * b.bb + 0.72 * b.hbp + 0.89 * singles(b) + 1.27 * b.d + 1.62 * b.t + 2.1 * b.hr
      den += obpDen(b)
      errors += n(b.e); chances += s.field
      if (s.fld) { const t = fieldTotals(s.fld); oae += t.oae; opp += t.opp }
      outs += p.outs; runs += earnedRuns(p); core += 13 * p.hr + 3 * (p.bb + p.hbp) - 2 * p.k
    }
    const wb = Math.min(1, den / FULL_PA), wp = Math.min(1, outs / FULL_OUTS)
    const mix = (value: number, fallback: number, w: number) => (w ? value * w + fallback * (1 - w) : fallback)
    const lgEra = div(runs * 27, outs)
    const lgv = lensValues(all), full = Math.min(1, den / FULL_PA, outs / FULL_OUTS)
    const m = Object.fromEntries((Object.keys(LENS_DEFAULT) as LensKey[]).map(k => [k, mix(lgv[k], LENS_DEFAULT[k], full)]))
    out[level] = { m, woba: mix(div(num, den), DEFAULT_BASE.woba, wb), era: mix(lgEra, DEFAULT_BASE.era, wp), fipc: mix(lgEra - div(core, outs / 3), DEFAULT_BASE.fipc, wp),
      err: mix(div(errors, chances), DEFAULT_BASE.err, Math.min(1, chances / FULL_CHANCES)), oae: mix(div(oae, opp), DEFAULT_BASE.oae, Math.min(1, opp / FULL_CHANCES)) }
  }
  return out
}

const pct = (a: number, b: number) => (b ? `${(a / b * 100).toFixed(1)}%` : '-')
/** 소수점 없는 백분율(분석 화면) */
export const pct0 = (a: number, b: number): string => (b ? `${Math.round((a / b) * 100)}%` : '-')
export const rate = (a: number, b: number) => (b ? rate3(a / b) : '-')
export const per = (a: number, b: number, digits = 2) => (b ? (a / b).toFixed(digits) : '-')

/** 대체 선수보다 더한 승수(약식). pos는 자리 보정(풀타임 600타석 기준 득점) */
function war(s: StatLine, pitcher: boolean, base: Baseline, pos = 0): number {
  if (pitcher) return ((base.era + 1 - fip(s.pitch, base)) * s.pitch.outs / 27) / 10
  const b = s.bat
  return ((woba(b) - base.woba) / 1.25 * b.pa + 0.2 * b.sb - 0.4 * b.cs + (20 + pos) * b.pa / 600) / 10
}

/** 화면과 AI에 함께 쓰는 지표 표: [이름, 값] */
export function metricSheet(s: StatLine, pitcher: boolean, base: Baseline, pos = 0): [string, string | number][] {
  if (pitcher) {
    const p = s.pitch, inPlay = p.bf - p.k - p.bb - p.hbp - p.hr, types = n(p.gb) + n(p.ld) + n(p.fb)
    const e = era(p)
    return [
      ['FIP', p.outs ? fip(p, base).toFixed(2) : '-'], ['ERA+', p.outs ? Math.round(clamp(base.era / Math.max(e, 0.5) * 100, 0, 999)) : '-'],
      ['K%', pct(p.k, p.bf)], ['BB%', pct(p.bb, p.bf)], ['K/BB', per(p.k, p.bb)], ['BB/9', per(p.bb * 27, p.outs)], ['HR/9', per(p.hr * 27, p.outs)],
      ['BAA', rate(p.h, p.bf - p.bb - p.hbp)], ['BABIP', rate(p.h - p.hr, inPlay)], ['GB%', pct(n(p.gb), types)], ['Hard%', pct(n(p.hard), types)],
      ['P/IP', per(p.pitches * 3, p.outs, 1)], ['QS', n(p.qs)], ['IRS%', pct(n(p.irs), n(p.ir))], ['RISP', rate(n(p.rh), n(p.rab))], ['vsL', rate(n(p.lh), n(p.lab))],
      ['WAR', war(s, true, base).toFixed(1)],
    ]
  }
  const b = s.bat, types = n(b.gb) + n(b.ld) + n(b.fb), w = woba(b)
  return [
    ['ISO', rate(totalBases(b) - b.h, b.ab)], ['BABIP', rate(b.h - b.hr, b.ab - b.k - b.hr + b.sf)], ['BB%', pct(b.bb, b.pa)], ['K%', pct(b.k, b.pa)], ['BB/K', per(b.bb, b.k)],
    ['SB%', pct(b.sb, b.sb + b.cs)], ['wOBA', obpDen(b) ? rate3(w) : '-'], ['wRC+', b.pa ? Math.round(Math.max(0, ((w - base.woba) / 1.25 + 0.115) / 0.115 * 100)) : '-'],
    ['Hard%', pct(n(b.hard), types)], ['GB%', pct(n(b.gb), types)], ['LD%', pct(n(b.ld), types)],
    ['RISP', rate(n(b.rh), n(b.rab))], ['vsL', rate(n(b.lh), n(b.lab))], ['vsR', rate(b.h - n(b.lh), n(b.lab) ? b.ab - n(b.lab) : 0)], ['GIDP', n(b.gidp)], ['E', n(b.e)],
      ['FPCT', rate(s.field - n(b.e), s.field)], ['AST', n(b.ast)], ['RTO%', rate(n(b.csA), n(b.csA) + n(b.sbA))],
    ['WAR', war(s, false, base, pos).toFixed(1)],
  ]
}
