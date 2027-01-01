import { levelStats } from './level-stats'
export { levelStats }
import { adjustTrust, npcOf } from '../npc/state'
import { clamp } from '../util'
import { luckPoints } from './analytics'
import { expectedEra, frontLens, lensBatting, lensHitter, lensPitcher, lensValues, managerLens, LENS_LUCK, type Lens } from './lens'
import { policyMerit } from './policy-effect'
import { overall } from './overall'
import { earnedRuns, type GameResult } from '../sim/game'
import { stintLog } from './form'
import { DEFAULT_BASE, era, pitchingGrade, woba, metricSheet, statScore, totalBases, fip, isStarter as startedMostly, type Baseline } from './metrics'
import { LEVELS, type Level } from '../data/teams'
import { LEVEL_STAT_DISCOUNT, PEN, ROTATION_SIZE, STARTER_VALUE, TRUST_BONUS_MAX, TRUST_PERF, EVAL_RECENT, SERVICE_DAYS_PER_YEAR } from './rules'
import { addBatting, addPitching, emptyStat, type ClubKey, type PenRole, type StatLine, type World } from './world'


/** 표본 크기(타자 타석, 투수 아웃)와 그 최소치 */
const sample = (isP: boolean, s: StatLine): number => (isP ? s.pitch.outs : s.bat.pa)
const minSample = (isP: boolean): number => (isP ? 45 : 60)
/** 옛 저장에 원본 없이 남은 점수 하나를 읽을 때만 쓰는 비율 */
const NOW_WEIGHT = 0.7

/** 선수가 지금 속한 레벨. 소속이 없으면(FA) 메이저로 본다 */
export function levelOf(world: World, id: string): Level {
  const key = seatOf(world, id)
  return key ? key.slice(key.indexOf(':') + 1) as Level : 'MLB'
}
/** 선수가 지금 속한 클럽. 소속이 없으면 undefined */
export function seatOf(world: World, id: string): ClubKey | undefined {
  let seats = seatCache.get(world.clubs)
  if (!seats) seatCache.set(world.clubs, seats = new Map())
  let key = seats.get(id)
  if (!key || !world.clubs[key]?.includes(id)) { // 옮겼거나 처음 찾는 선수
    if (world.freeAgents.includes(id)) return undefined
    key = (Object.keys(world.clubs) as ClubKey[]).find(k => world.clubs[k].includes(id))
    if (!key) return undefined
    seats.set(id, key)
  }
  return key
}

/** 선발 투수인지. 올 시즌 3경기 이상 나왔으면 선발 비율(절반 이상)로, 아니면 소속 구단 투수 가운데 체력 순위로 본다(로테이션은 체력 상위 ROTATION_SIZE명) */
export function isStarter(world: World, id: string): boolean {
  const p = world.players[id]
  if (p.position !== 'P' || !p.pitch) return false
  const s = world.stats[id]
  if (s && s.g >= 3) return s.gs * 2 >= s.g
  const key = seatOf(world, id)
  if (!key) return false
  const st = p.pitch.stamina
  let above = 0
  for (const x of world.clubs[key]) {
    const q = world.players[x].pitch
    if (x !== id && q && (q.stamina > st || (q.stamina === st && x < id)) && ++above >= ROTATION_SIZE) return false
  }
  return true
}

/** 보직의 가치: 불펜 보직은 PEN.value, 선발은 STARTER_VALUE. 지금 레벨에서 견줄 때만 붙인다(아래 레벨의 클로저를 위 레벨 자리와 견줄 때는 없다) */
function penBonus(world: World, id: string, at: Level, as?: Level): number {
  if (as && as !== at) return 0
  const key = seatOf(world, id), role = key && world.pen?.[key]?.roles[id]
  return role ? PEN.value[role] : isStarter(world, id) ? STARTER_VALUE : 0
}
/** 선수 소속 구단 id */
const teamOf = (world: World, id: string): string | undefined => { const k = seatOf(world, id); return k?.slice(0, k.indexOf(':')) }
/** 운을 가린 성적 점수. 보는 눈(lens)이 있으면 그 성향의 지표로 매긴다. 분석형 투수는 xERA에 기대 성적이 들어 있어 운 보정을 더하지 않는다 */
function scored(world: World, id: string, s: StatLine, isP: boolean, base: Baseline, lens?: Lens): number {
  if (!lens) return statScore(s, isP, base) + luckPoints(world, s, isP, teamOf(world, id))
  const luck = isP && lens === 'analytic' ? 0 : luckPoints(world, s, isP, teamOf(world, id), LENS_LUCK[lens])
  return luck + (isP
    ? lensPitcher(lens, s, base, fip(s.pitch, base), base.era, startedMostly(s))
    : lensHitter(lens, s, base, world.players[id].position, woba(s.bat)))
}
/** 소속 구단의 감독·프런트가 이 선수를 보는 눈. 소속이 없으면 중립 */
export function managerView(world: World, id: string): Lens | undefined {
  const t = teamOf(world, id)
  return t ? managerLens(world, t, world.players[id].position === 'P') : undefined
}
export function frontView(world: World, id: string): Lens | undefined {
  const t = teamOf(world, id)
  return t ? frontLens(world, t) : undefined
}

/** 선수가 마지막으로 있던 클럽. 구단 판단마다 수천 번 찾아서 기억해 두고, 쓸 때마다 맞는지 본다 */
const seatCache = new WeakMap<World['clubs'], Map<string, ClubKey>>()
const baseOf = (world: World, level: Level): Baseline => world.lg?.[level] ?? DEFAULT_BASE

/** 시범경기 성적 점수(−4~4). 경기가 적어 최소 표본(타석 40, 아웃 30)을 낮춘다 */
export const springScore = (isP: boolean, s: StatLine): number => (sample(isP, s) >= (isP ? 30 : 40) ? statScore(s, isP, DEFAULT_BASE) : 0)

const FORM = {
  years: [5, 4, 3], // 최신 시즌부터 표본에 곱하는 가중치
  carry: 0.15, // 시즌 표본을 채운 뒤에도 남기는 과거 비중
  future: 0.75, // 장기 판단에서 다년 성적의 비중
  stability: 0.12, // 시즌 점수 표준편차 1점당 계약 평가 차이
  neutral: 1, // 꾸준함 가감이 없는 표준편차
}

type Sample = { n: number; value: number }
const mixed = (a: number, b: number, weight: number) => a + (b - a) * weight

function translate(score: number, from: Level, to: Level, pitcher: boolean, base: Baseline, target: Baseline): number {
  const gap = LEVELS.indexOf(to) - LEVELS.indexOf(from)
  if (!gap) return score
  const ratio = pitcher ? target.era / base.era : target.woba / base.woba
  const discount = gap * score > 0 ? LEVEL_STAT_DISCOUNT ** Math.abs(gap) : 1
  return clamp(score * (Number.isFinite(ratio) && ratio > 0 ? ratio : 1) * discount, -4, 4)
}

/** 지금 뛰는 레벨에 한정한 원본. 이동 후 첫 경기 전에는 비어 있다. */
export function statAt(w: World, id: string, level = levelOf(w, id)): StatLine | undefined {
  return levelStats(w, id, levelOf(w, id)).find(r => r.level === level)?.stat
}

/** 해당 레벨의 시즌 점수. 시상처럼 다른 레벨을 섞지 않는 용도다. */
export function seasonScore(w: World, id: string, level = levelOf(w, id)): number {
  const p = w.players[id].position === 'P', s = statAt(w, id, level)
  return s && sample(p, s) >= minSample(p) ? scored(w, id, s, p, baseOf(w, level)) : 0
}

function current(w: World, id: string, to: Level, minors = false, lens?: Lens): Sample {
  const pitcher = w.players[id].position === 'P'
  let n = 0, sum = 0
  for (const { level, stat } of levelStats(w, id, w.played?.[id] ?? levelOf(w, id))) {
    if (minors && level === 'MLB') continue
    const count = sample(pitcher, stat)
    if (!count) continue
    const base = baseOf(w, level)
    sum += count * translate(scored(w, id, stat, pitcher, base, lens), level, to, pitcher, base, baseOf(w, to))
    n += count
  }
  return { n, value: n ? sum / n : 0 }
}

function past(w: World, id: string, to: Level, pitcher: boolean): Sample[] {
  const years: Sample[] = []
  for (const [year, level, n, score] of w.history?.[id] ?? []) {
    const i = w.year - year - 1
    if (i < 0 || i >= FORM.years.length) continue
    const lg = w.lgPast?.[year] ?? w.recentYears?.find(a => a.year === year)?.lg
    const row = years[i] ??= { n: 0, value: 0 }
    row.value += n * translate(score, level, to, pitcher, lg?.[level] ?? DEFAULT_BASE, lg?.[to] ?? DEFAULT_BASE)
    row.n += n
  }
  for (const r of years) if (r) r.value /= r.n
  return years
}

function weighted(rows: Sample[], min: number): number {
  let sum = 0, n = 0
  rows.forEach((r, i) => {
    if (!r) return
    const weight = r.n * FORM.years[i]
    n += weight; sum += r.value * weight
  })
  return sum / Math.max(n, min * FORM.years[0])
}

/** 올해 표본이 생기면 올해부터 세 해, 개막 전에는 직전 세 해를 쓴다. 흔들림은 표본을 채운 해만 센다. */
export function trend(w: World, id: string, to = levelOf(w, id), lens?: Lens) {
  const pitcher = w.players[id].position === 'P', min = minSample(pitcher)
  const now = current(w, id, to, false, lens), previous = past(w, id, to, pitcher)
  const rows = now.n ? [now, ...previous.slice(0, 2)] : previous
  const enough = rows.filter(r => r && r.n >= min)
  const mean = enough.reduce((s, r) => s + r.value, 0) / (enough.length || 1)
  const spread = enough.length < 2 ? undefined : Math.sqrt(enough.reduce((s, r) => s + (r.value - mean) ** 2, 0) / enough.length)
  const prior = previous.length ? weighted(previous, min) : w.prev?.[id]
  const confidence = Math.min(1, now.n / min)
  const season = prior === undefined ? (now.n >= min ? now.value : 0) : mixed(prior, now.value, confidence * (1 - FORM.carry))
  const long = previous.length ? weighted(rows, min) : season
  return { season, long, spread }
}

/** 시즌 중심 판단. 지난 원본이 없는 옛 저장은 기존 점수 한 해를 임시로 쓴다. */
export function perfBonus(w: World, id: string, level?: Level, lens?: Lens): number {
  if (!w.stats[id] && !w.history?.[id] && id !== w.me.playerId) return w.prev?.[id] ?? 0
  const to = level ?? (id === w.me.playerId ? w.me.level : levelOf(w, id))
  if (w.history?.[id]) return trend(w, id, to, lens).season
  const now = current(w, id, to, false, lens), prev = w.prev?.[id], min = minSample(w.players[id].position === 'P')
  if (prev === undefined) return now.n >= min ? now.value : 0
  return mixed(prev, now.value, Math.min(1, now.n / min) * NOW_WEIGHT)
}

/** 보직 중요도(PEN.weight). 지금 레벨에서 견줄 때만 붙인다. 보직이 없으면(선발·타자) 1 */
export function roleWeight(w: World, id: string, to?: Level): number {
  if (!w.pen || (to && to !== levelOf(w, id))) return 1
  const key = seatOf(w, id), role = key && w.pen[key]?.roles[id]
  return role ? PEN.weight[role] : 1
}

/** 이 레벨에서의 평가용 성적 점수: 보직 중요도를 곱한다(감독 신뢰·요청·주변 의견이 쓴다). 보직 배정 자체는 곱하지 않은 perfBonus를 쓴다 */
export const levelPerfBonus = (w: World, id: string, level?: Level, lens?: Lens): number => perfBonus(w, id, level, lens) * roleWeight(w, id, level)

/** 연봉 평가의 보직: 그 시즌 세이브·홀드로 보고, 모자라면 지금 보직표를 본다 */
export function roleOfRecord(w: World, id: string): PenRole | undefined {
  const s = w.stats[id]?.pitch
  if (s && s.sv >= PEN.record.sv) return 'closer'
  if (s && s.hld >= PEN.record.hld) return 'setup'
  const key = seatOf(w, id)
  return key ? w.pen?.[key]?.roles[id] : undefined
}

/** 장기 계약과 거래에서는 여러 해의 수준과 꾸준함을 함께 본다. */
export function futureBonus(w: World, id: string, to?: Level, lens?: Lens): number {
  if (!w.history?.[id]) return perfBonus(w, id, to, lens)
  const { season, long, spread } = trend(w, id, to, lens)
  return mixed(season, long, FORM.future) + (spread === undefined ? 0 : (FORM.neutral - spread) * FORM.stability)
}

/** 보호 명단·계약·개막 경쟁용 평가. */
export function futureMerit(w: World, id: string, to?: Level, lens = frontView(w, id)): number {
  // 계약은 계약 값에서 되먹이지 않게 장기 판단에는 넣지 않는다
  return overall(w.players[id]) + careerValue(w, id, to, lens, { future: true, skip: ['contract'] }) + policyMerit(w, w.players[id].age, teamOf(w, id)) + penBonus(w, id, levelOf(w, id), to)
}

/** AFL 선발에는 마이너에서 뛴 경기만 반영한다. */
export function minorPerformance(w: World, id: string) {
  const result = current(w, id, levelOf(w, id), true)
  return { score: result.n >= minSample(w.players[id].position === 'P') ? result.value : 0,
    games: levelStats(w, id).reduce((g, r) => g + (r.level === 'MLB' ? 0 : r.stat.g), 0) }
}

export type Factor = 'age' | 'now' | 'past' | 'trend' | 'awards' | 'injury' | 'contract'
export type Tier = 'rookie' | 'mid' | 'veteran'
/** 능력치에 더하고 빼는 값을 나누는 비율. 신인은 앞날(변화·나이), 중간 연차는 지금 성적, 베테랑은 남은 가치를 본다 */
const SHARE: Record<Tier, Record<Factor, number>> = {
  rookie: { age: 0.2, now: 0.25, past: 0, trend: 0.35, awards: 0.05, injury: 0.1, contract: 0.05 },
  mid: { age: 0.1, now: 0.4, past: 0.15, trend: 0.1, awards: 0.05, injury: 0.1, contract: 0.1 },
  veteran: { age: 0.15, now: 0.25, past: 0.15, trend: 0.15, awards: 0.05, injury: 0.15, contract: 0.1 },
}
const VALUE = {
  scale: 7.5,                 // 모든 항목이 끝까지 좋을 때의 가점. 메이저 선수의 가감 폭(표준편차 약 2점)이 성적 점수만 더할 때와 같게 맞춘 값
  ageMid: { rookie: 23, mid: 28, veteran: 33 } as Record<Tier, number>, ageSpan: 5,
  rookieOld: -0.6,            // 늦게 건너온 신인을 나이만으로 묻지 않는다
  trendFull: 3,               // 최소 표본의 이 배수를 채운 두 해라야 변화를 다 믿는다
  awards: 2, hurt: 180, contractK: 60_000,
}

/** 서비스 연차(시즌 시작 기준) */
export function tierOf(w: World, id: string): Tier {
  const st = w.status[id], years = (st.mlbDays - st.seasonMlbDays) / SERVICE_DAYS_PER_YEAR
  return years < 3 ? 'rookie' : years < 6 ? 'mid' : 'veteran'
}

/** 올해 성적만(과거는 따로 센다). 표본이 모자라면 0 쪽으로 줄이고, 시즌 중의 판단(future 아님)은 최근 경기와 보직을 반영한다 */
function thisSeason(w: World, id: string, to: Level, lens: Lens | undefined, future: boolean): number {
  const { n, value } = current(w, id, to, false, lens)
  const season = value * Math.min(1, n / minSample(w.players[id].position === 'P')) // current()는 지난해를 섞지 않는다
  return future ? season : withRecent(w, id, season, to) * roleWeight(w, id, to)
}

/** 평가 항목마다 −1~1. future면 지금 성적에 최근 경기를 섞지 않는다 */
export function factors(w: World, id: string, as?: Level, lens?: Lens, future = false): Record<Factor, number> {
  const p = w.players[id], pitcher = p.position === 'P', min = minSample(pitcher), tier = tierOf(w, id), to = as ?? levelOf(w, id)
  const previous = w.history?.[id] ? past(w, id, to, pitcher) : []
  const now = current(w, id, to, false, lens)
  const [a, b] = (now.n >= min ? [now, ...previous] : previous).filter(r => r && r.n >= min)
  const full = min * VALUE.trendFull
  let awards = 0, hurt = w.yearNotes?.[id]?.hurt ?? 0
  for (const year of w.recentYears ?? []) {
    const n = year.notes?.[id]
    awards += n?.awards?.length ?? 0; hurt += n?.hurt ?? 0
  }
  const deal = w.status[id].contract
  const age = clamp((VALUE.ageMid[tier] - p.age) / VALUE.ageSpan, -1, 1)
  return {
    age: tier === 'rookie' ? Math.max(VALUE.rookieOld, age) : age,
    now: clamp(thisSeason(w, id, to, lens, future) / 4, -1, 1),
    past: clamp((previous.length ? weighted(previous, min) : w.prev?.[id] ?? 0) / 4, -1, 1), // 원본이 없는 옛 저장은 지난 점수 한 해
    trend: a && b ? clamp((a.value - b.value) / 4, -1, 1) * Math.min(1, a.n / full) * Math.min(1, b.n / full) : 0,
    awards: Math.min(1, awards / VALUE.awards),
    injury: -Math.min(1, hurt / VALUE.hurt),
    contract: deal && !deal.minor ? Math.min(1, deal.salaryK * deal.yearsLeft / VALUE.contractK) : 0,
  }
}

/** 능력치 밖의 평가: 항목을 연차별 비율로 더한다. skip은 그 판단에 넣지 않는 항목 */
export function careerValue(w: World, id: string, as?: Level, lens?: Lens, o: { future?: boolean; skip?: readonly Factor[] } = {}): number {
  const x = factors(w, id, as, lens, o.future), share = SHARE[tierOf(w, id)]
  let sum = 0
  for (const k in share) if (!o.skip?.includes(k as Factor)) sum += share[k as Factor] * x[k as Factor]
  return VALUE.scale * sum
}

/** 승강은 시즌에 최근 기용 성적을 조금 섞는다. */
export function merit(w: World, id: string, as?: Level, lens = frontView(w, id)): number {
  return overall(w.players[id]) + careerValue(w, id, as, lens) + penBonus(w, id, levelOf(w, id), as) + policyMerit(w, w.players[id].age, teamOf(w, id))
}

/** 감독의 눈으로 본 평가. 위 함수들은 lens를 주지 않으면 merit·futureMerit은 프런트의 눈, 나머지는 중립이다 */
export const mgrMerit = (w: World, id: string, as?: Level): number => merit(w, id, as, managerView(w, id))
export const mgrEval = (w: World, id = w.me.playerId, to?: Level): number => evalBonus(w, id, to, managerView(w, id))
export const mgrPerf = (w: World, id: string, level?: Level): number => perfBonus(w, id, level, managerView(w, id))
export const mgrLevel = (w: World, id: string, level?: Level): number => levelPerfBonus(w, id, level, managerView(w, id))
export const mgrFuture = (w: World, id: string, to?: Level): number => futureBonus(w, id, to, managerView(w, id))
export const frontLevel = (w: World, id: string): number => levelPerfBonus(w, id, undefined, frontView(w, id))

/** 지금 클럽의 최근 경기 기록. 타자는 타석, 투수는 아웃이 EVAL_RECENT에 찰 때까지 거슬러 모은다 */
function recentStat(world: World, isP: boolean): StatLine {
  const stat = emptyStat()
  for (const e of [...stintLog(world)].reverse()) {
    if (sample(isP, stat) >= (isP ? EVAL_RECENT.outs : EVAL_RECENT.pa)) break
    if (!(isP ? e.pitch : e.bat)) continue
    stat.g++; if (e.started) stat.gs++
    if (e.bat) addBatting(stat.bat, e.bat)
    if (e.pitch) addPitching(stat.pitch, e.pitch)
  }
  return stat
}

// 경기마다 표본과 wOBA 분자 또는 투수 FIP 분자·자책점만 남긴다.
type Window = [club: string, games: number[][]]

/** 양 팀의 최근 경기 창을 같은 방식으로 갱신한다. 클럽을 옮긴 뒤엔 처음부터 다시 센다. */
export function recordRecent(w: World, id: string, result: GameResult, started: boolean): void {
  const pitcher = w.players[id].position === 'P', b = result.batting[id], p = result.pitching[id]
  const row = pitcher ? p && [p.outs, 13 * p.hr + 3 * (p.bb + p.hbp) - 2 * p.k, earnedRuns(p), +started]
    : b && [b.pa, Math.round(woba(b) * (b.ab + b.bb + b.hbp + b.sf) * 100), b.ab + b.bb + b.hbp + b.sf]
  if (!row || !pitcher && !row[0]) return
  const key = seatOf(w, id)
  if (!key) return
  const recent = w.short ??= {}, games = recent[id]?.[0] === key ? recent[id][1] : []
  games.unshift(row)
  let n = 0, count = 0
  for (const r of games) {
    n += r[0]; count++
    if (n >= (pitcher ? EVAL_RECENT.outs : EVAL_RECENT.pa)) break
  }
  games.length = count
  recent[id] = [key, games]
}

function shortScore(w: World, id: string): Sample {
  const pitcher = w.players[id].position === 'P', base = baseOf(w, levelOf(w, id))
  const window: Window | undefined = w.short?.[id]
  if (!window || window[0] !== seatOf(w, id)) {
    if (id !== w.me.playerId) return { n: 0, value: 0 }
    const stat = recentStat(w, pitcher)
    return { n: sample(pitcher, stat), value: statScore(stat, pitcher, base) }
  }
  let n = 0, num = 0, den = 0, gs = 0
  for (const r of window[1]) { n += r[0]; num += r[1]; den += r[2]; gs += r[3] ?? 0 }
  if (!pitcher) return { n, value: den ? clamp((num / 100 / den - base.woba) * 48, -4, 4) : 0 }
  const outsPerStart = gs * 2 >= window[1].length && gs ? n / gs : 0
  return { n, value: n ? pitchingGrade(base, num * 3 / n + base.fipc, den * 27 / n, outsPerStart) : 0 }
}

/** 단기 대화와 기용에 쓰는 현 클럽의 최근 성적. */
export function recentBonus(w: World, id = w.me.playerId): number {
  const { n, value } = shortScore(w, id)
  return value * Math.min(1, n / (w.players[id].position === 'P' ? EVAL_RECENT.outs : EVAL_RECENT.pa))
}

/** 표본이 모자랄 때에는 최근 성적의 비중을 줄인다. */
export function evalBonus(w: World, id = w.me.playerId, to?: Level, lens?: Lens): number {
  return rawEval(w, id, to, lens) * roleWeight(w, id, to) // 중요한 보직일수록 같은 성적을 더 크게 본다
}
const rawEval = (w: World, id: string, to?: Level, lens?: Lens): number => withRecent(w, id, perfBonus(w, id, to, lens), to)
/** 시즌 판단에 최근 경기를 섞는다 */
function withRecent(w: World, id: string, season: number, to?: Level): number {
  if (w.phase !== 'season' || (!w.short?.[id] && id !== w.me.playerId)) return season
  const { n, value } = shortScore(w, id)
  if (!n) return season
  const pitcher = w.players[id].position === 'P', at = levelOf(w, id)
  const score = to ? translate(value, at, to, pitcher, baseOf(w, at), baseOf(w, to)) : value
  return mixed(season, score, EVAL_RECENT.weight * Math.min(1, n / (pitcher ? EVAL_RECENT.outs : EVAL_RECENT.pa)))
}

/** 승강 점수에 들어가는 감독·프런트 신뢰 보정 */
export function trustBonus(world: World): number {
  const t = (npcOf(world, 'manager').trust + npcOf(world, 'front').trust) / 2
  return (t - 50) / 50 * TRUST_BONUS_MAX
}

/** 승강 점수에서 능력치에 더하는 값: 내 성적과 신뢰 */
export const moveBonus = (world: World): number => careerValue(world, world.me.playerId, undefined, frontView(world, world.me.playerId)) + trustBonus(world)

/** 감독이 성적을 보고 갖게 되는 신뢰 */
const trustTarget = (world: World, role: 'manager' | 'front' = 'manager'): number => {
  const view = role === 'manager' ? managerView : frontView
  return clamp(50 + levelPerfBonus(world, world.me.playerId, undefined, view(world, world.me.playerId)) * TRUST_PERF.per, 10, 90)
}

/** 신뢰를 성적에 맞는 값으로 조금 당긴다. 올해도 지난해도 성적이 없으면 그대로 */
function followPerf(world: World, role: 'manager' | 'front', step: number): void {
  const id = world.me.playerId
  const isP = world.players[id].position === 'P', s = world.stats[id]
  if (!world.history?.[id] && world.prev?.[id] === undefined && !(s && sample(isP, s) >= minSample(isP))) return
  const gap = trustTarget(world, role) - npcOf(world, role).trust
  adjustTrust(world, role, clamp(gap * TRUST_PERF.pull, -step, step))
}
export function weeklyTrust(world: World): void {
  followPerf(world, 'manager', TRUST_PERF.step)
  followPerf(world, 'front', TRUST_PERF.frontStep)
}

/** 말로는 감독 신뢰가 성적이 말하는 값보다 slack 넘게 오르지 않는다. 깎이는 것은 그대로 */
export function capPraise(world: World, say: () => void): void {
  const n = npcOf(world, 'manager'), cap = Math.max(n.trust, trustTarget(world) + TRUST_PERF.slack)
  say()
  n.trust = Math.min(n.trust, cap)
}


/** AI에게 보내는 올 시즌 성적표: 기본 기록과 세부 지표. 기록이 없으면 빈 객체 */
export function statSheet(world: World, id: string): Record<string, string | number> {
  const level = id === world.me.playerId ? world.me.level : levelOf(world, id)
  const s = statAt(world, id, level), isP = world.players[id].position === 'P'
  const previous: Record<string, string> = {}
  if (!s || sample(isP, s) < minSample(isP)) {
    const levels = levelStats(world, id)
    const last = world.played?.[id] !== level ? world.played?.[id] : undefined
    const prior = last ?? Object.keys(world.left?.[id] ?? {}).at(-1) ?? levels.filter(r => r.level !== level).at(-1)?.level
    const line = levels.find(r => r.level === prior)?.stat
    if (line?.g) previous.previous = prior + ' ' + (lineSummary(line, isP)?.text ?? line.g + '경기')
  }
  if (!s?.g) return previous
  const b = s.bat, p = s.pitch
  const basic: [string, string | number][] = isP
    ? [['G', s.g], ['GS', s.gs], ['W', p.w], ['L', p.l], ['SV', p.sv], ['HLD', p.hld], ['IP', Math.round(p.outs / 3 * 10) / 10], ['ERA', p.outs ? era(p).toFixed(2) : '-'],
      ['SO', p.k], ['BB', p.bb], ['HR', p.hr]]
    : [['G', s.g], ['PA', b.pa], ['AVG', b.ab ? (b.h / b.ab).toFixed(3) : '-'], ['OPS', b.ab ? ((b.h + b.bb + b.hbp) / (b.ab + b.bb + b.hbp + b.sf) + totalBases(b) / b.ab).toFixed(3) : '-'], ['HR', b.hr], ['RBI', b.rbi], ['SB', b.sb], ['BB', b.bb], ['SO', b.k]]
  return { ...Object.fromEntries([...basic, ...metricSheet(s, isP, baseOf(world, level))]), ...previous }
}

/** 지금 클럽의 최근 기록을 한 줄로: 보여 줄 문장과 좋고 나쁨(−1·0·1). 기록이 모자라면 null */
export function recentFacts(world: World): { text: string; tone: -1 | 0 | 1 } | null {
  const id = world.me.playerId, isP = world.players[id].position === 'P', stat = recentStat(world, isP)
  const n = sample(isP, stat)
  if (n < (isP ? 30 : 40)) return null
  const score = statScore(stat, isP, baseOf(world, world.me.level)), tone = score >= 0.7 ? 1 : score <= -0.7 ? -1 : 0
  if (isP) return { text: `최근 ${Math.round(stat.pitch.outs / 3 * 10) / 10}이닝 평균자책점 ${era(stat.pitch).toFixed(2)}입니다.`, tone }
  const b = stat.bat
  return { text: `최근 ${b.pa}타석 타율 ${(b.ab ? b.h / b.ab : 0).toFixed(3).replace(/^0/, '')}(${b.ab}타수 ${b.h}안타)입니다.`, tone }
}

/** 보는 눈의 지표로 적은 기록과 그 숫자들의 좋고 나쁨 */
function lensLine(s: StatLine, isP: boolean, base: Baseline, lens: Lens): { text: string; tone: -1 | 0 | 1 } {
  const v = lensValues(s), p = s.pitch, b = s.bat, dot = (x: number) => x.toFixed(3).replace(/^0/, ''), starter = startedMostly(s)
  const score = isP ? lensPitcher(lens, s, base, fip(p, base), base.era, starter) : lensBatting(lens, s, base, woba(b))
  const tone = score >= 0.7 ? 1 : score <= -0.7 ? -1 : 0
  const text = isP
    ? lens === 'classic' ? `평균자책점 ${v.era.toFixed(2)}, ${starter ? `${p.w}승, 삼진 ${p.k}개` : `삼진 ${p.k}개, ${p.sv}세이브 ${p.hld}홀드`}`
      : lens === 'specialist' ? `평균자책점 ${v.era.toFixed(2)}, WHIP ${v.whip.toFixed(2)}, 삼진/볼넷 ${v.kbb.toFixed(2)}`
      : `FIP ${fip(p, base).toFixed(2)}, xERA ${expectedEra(s).toFixed(2)}, K-BB% ${(v.kbbp * 100).toFixed(1)}%`
    : lens === 'classic' ? `타율 ${dot(v.avg)}, 홈런 ${b.hr}, 타점 ${b.rbi}`
      : lens === 'specialist' ? `OPS ${dot(v.ops)}, 출루율 ${dot(v.obp)}, 장타율 ${dot(v.slg)}`
      : `wRC+ ${Math.round(Math.max(0, ((woba(b) - base.woba) / 1.25 + 0.115) / 0.115 * 100))}, wOBA ${dot(woba(b))}`
  return { text, tone }
}

/** 올 시즌 이 레벨의 기록을 한 줄로 */
export function seasonFacts(world: World, lens?: Lens): { text: string; tone: -1 | 0 | 1 } | null {
  const id = world.me.playerId, isP = world.players[id].position === 'P', sheet = statSheet(world, id)
  const score = seasonScore(world, id, world.me.level), stat = statAt(world, id, world.me.level)
  if (!sheet.G || !stat || sample(isP, stat) < minSample(isP)) {
    if (!sheet.previous) return null
    const here = stat?.g ? '지금 레벨 ' + stat.g + '경기, ' : ''
    return { text: here + '직전 레벨 ' + sheet.previous, tone: 0 }
  }
  const tone = score >= 0.7 ? 1 : score <= -0.7 ? -1 : 0
  if (lens) { const line = lensLine(stat, isP, baseOf(world, world.me.level), lens); return { text: `올 시즌 ${sheet.G}경기 ${line.text}입니다.`, tone: line.tone } }
  return { text: isP ? `올 시즌 ${sheet.G}경기 평균자책점 ${sheet.ERA}입니다.` : `올 시즌 ${sheet.G}경기 타율 ${String(sheet.AVG).replace(/^0\./, '.')}, OPS ${String(sheet.OPS).replace(/^0\./, '.')}입니다.`, tone }
}

/** 한 시즌 기록을 한 줄로(통보 근거용): 타자 "68경기 타율 .251, OPS .671", 투수 "16경기 평균자책점 2.45". 기록이 없으면 null */
export function lineSummary(s: StatLine | undefined, isP: boolean, lens?: Lens, base: Baseline = DEFAULT_BASE): { text: string; tone: -1 | 0 | 1 } | null {
  if (!s?.g || sample(isP, s) < minSample(isP)) return null
  if (lens) { const line = lensLine(s, isP, base, lens); return { text: `${s.g}경기 ${line.text}`, tone: line.tone } }
  const score = statScore(s, isP, DEFAULT_BASE), tone = score >= 0.7 ? 1 : score <= -0.7 ? -1 : 0
  if (isP) return { text: `${s.g}경기 평균자책점 ${era(s.pitch).toFixed(2)}`, tone }
  const b = s.bat, avg = b.ab ? b.h / b.ab : 0, ops = b.ab ? (b.h + b.bb + b.hbp) / (b.ab + b.bb + b.hbp + b.sf) + totalBases(b) / b.ab : 0
  return { text: `${s.g}경기 타율 ${avg.toFixed(3).replace(/^0/, '')}, OPS ${ops.toFixed(3).replace(/^0/, '')}`, tone }
}
