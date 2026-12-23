import { adjustTrust, npcOf } from '../npc/state'
import { clamp } from '../util'
import { luckPoints } from './analytics'
import { policyMerit } from './policy-effect'
import { overall } from './overall'
import { clubLog } from './form'
import { DEFAULT_BASE, era, hitterScore, metricSheet, statScore, totalBases, type Baseline } from './metrics'
import { LEVELS, type Level } from '../data/teams'
import { LEVEL_STAT_DISCOUNT, PEN, TRUST_BONUS_MAX, TRUST_PERF, LINEUP_RECENT_PA, EVAL_RECENT } from './rules'
import { addBatting, addPitching, emptyStat, type ClubKey, type StatLine, type World } from './world'


/** 표본 크기(타자 타석, 투수 아웃)와 그 최소치 */
const sample = (isP: boolean, s: StatLine): number => (isP ? s.pitch.outs : s.bat.pa)
const minSample = (isP: boolean): number => (isP ? 45 : 60)
/** 올 시즌과 지난 시즌을 섞는 비율 */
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

/** 불펜 보직의 가치. 지금 레벨에서 견줄 때만 붙인다(아래 레벨의 클로저를 위 레벨 자리와 견줄 때는 없다) */
function penBonus(world: World, id: string, at: Level, as?: Level): number {
  if (!world.pen || (as && as !== at)) return 0
  const key = seatOf(world, id), role = key && world.pen[key]?.roles[id]
  return role ? PEN.value[role] : 0
}
/** 선수 소속 구단 id */
const teamOf = (world: World, id: string): string | undefined => { const k = seatOf(world, id); return k?.slice(0, k.indexOf(':')) }
/** 운을 가린 성적 점수: 기본 점수에 구단의 분석 활용도만큼 기대 성적과 실제 성적의 차이를 반영한다 */
const scored = (world: World, id: string, s: StatLine, isP: boolean, base: Baseline): number =>
  statScore(s, isP, base) + luckPoints(world, s, isP, teamOf(world, id))

/** 선수가 마지막으로 있던 클럽. 구단 판단마다 수천 번 찾아서 기억해 두고, 쓸 때마다 맞는지 본다 */
const seatCache = new WeakMap<World['clubs'], Map<string, ClubKey>>()
const baseOf = (world: World, level: Level): Baseline => world.lg?.[level] ?? DEFAULT_BASE

/** 시범경기 성적 점수(−4~4). 경기가 적어 최소 표본(타석 40, 아웃 30)을 낮춘다 */
export const springScore = (isP: boolean, s: StatLine): number => (sample(isP, s) >= (isP ? 30 : 40) ? statScore(s, isP, DEFAULT_BASE) : 0)

/** 지난 시즌 점수와 섞는다. 지난 기록이 없으면 표본을 채워야 값이 난다 */
function blend(world: World, id: string, now: number, count: number, min: number): number {
  const prev = world.prev?.[id]
  if (prev === undefined) return count >= min ? now : 0
  const w = NOW_WEIGHT * Math.min(1, count / min)
  return w * now + (1 - w) * prev
}

/** 구단과 감독이 선수를 평가하는 값: 능력치 + 성적. 위 레벨 자리를 견줄 때는 as에 그 레벨을 준다(아래 레벨의 호성적과 위 레벨의 부진은 깎는다) */
export function merit(world: World, id: string, as?: Level): number {
  return meritBase(world, id, as) + policyMerit(world, world.players[id].age, teamOf(world, id))   // 내 구단 선수에는 월간 회의 방침이 얹힌다
}
function meritBase(world: World, id: string, as?: Level): number {
  const ability = overall(world.players[id])
  if (id === world.me.playerId) return ability + evalBonus(world) + penBonus(world, id, world.me.level, as)
  if (!world.stats[id] && world.prev?.[id] === undefined) return ability
  const at = levelOf(world, id), below = as ? LEVELS.indexOf(as) - LEVELS.indexOf(at) : 0
  const score = perfBonus(world, id, at)
  const discounted = below > 0 ? score > 0 : below < 0 && score < 0
  return ability + score * (discounted ? LEVEL_STAT_DISCOUNT ** Math.abs(below) : 1) + penBonus(world, id, at, as)
}

/** 올 시즌 지표로 만든 성적 점수(지난 시즌 제외). 표본이 작으면 0 */
export function seasonScore(world: World, id: string, level?: Level): number {
  const isP = world.players[id].position === 'P', s = world.stats[id]
  return s && sample(isP, s) >= minSample(isP) ? scored(world, id, s, isP, baseOf(world, level ?? levelOf(world, id))) : 0
}

/** 성적 보정(−4~4): 올 시즌 지표와 지난 시즌 점수. 월드를 바꾸지 않는다. */
export function perfBonus(world: World, id: string, level?: Level): number {
  const isP = world.players[id].position === 'P', s = world.stats[id]
  const count = s ? sample(isP, s) : 0
  return blend(world, id, count ? scored(world, id, s!, isP, baseOf(world, level ?? levelOf(world, id))) : 0, count, minSample(isP))
}

/** 지금 클럽의 최근 타석으로 만든 내 타자 성적 보정(−4~4). 타석이 적으면 그만큼 줄인다. */
export function recentBonus(world: World): number {
  const stat = emptyStat()
  for (const e of [...clubLog(world)].reverse()) {
    if (stat.bat.pa >= LINEUP_RECENT_PA) break
    if (e.bat) addBatting(stat.bat, e.bat)
  }
  return stat.bat.pa ? hitterScore(stat.bat, baseOf(world, world.me.level), stat.field) * Math.min(1, stat.bat.pa / LINEUP_RECENT_PA) : 0
}

/** 지금 클럽의 최근 경기 기록. 타자는 타석, 투수는 아웃이 EVAL_RECENT에 찰 때까지 거슬러 모은다 */
function recentStat(world: World, isP: boolean): StatLine {
  const stat = emptyStat()
  for (const e of [...clubLog(world)].reverse()) {
    if (sample(isP, stat) >= (isP ? EVAL_RECENT.outs : EVAL_RECENT.pa)) break
    if (!(isP ? e.pitch : e.bat)) continue
    stat.g++; if (e.started) stat.gs++
    if (e.bat) addBatting(stat.bat, e.bat)
    if (e.pitch) addPitching(stat.pitch, e.pitch)
  }
  return stat
}

/** 내 선수를 평가하는 성적 점수(−4~4). 시즌 중에는 시즌 전체에 최근 성적을 섞는다(최근 기록이 적으면 그만큼만) */
export function evalBonus(world: World): number {
  const id = world.me.playerId, season = levelPerfBonus(world, id)
  if (world.phase !== 'season') return season
  const isP = world.players[id].position === 'P', stat = recentStat(world, isP), n = sample(isP, stat)
  if (!n) return season
  const w = EVAL_RECENT.weight * Math.min(1, n / (isP ? EVAL_RECENT.outs : EVAL_RECENT.pa))
  return (1 - w) * season + w * statScore(stat, isP, baseOf(world, world.me.level))
}

/** 승강 점수에 들어가는 감독·프런트 신뢰 보정 */
export function trustBonus(world: World): number {
  const t = (npcOf(world, 'manager').trust + npcOf(world, 'front').trust) / 2
  return (t - 50) / 50 * TRUST_BONUS_MAX
}

/** 승강 점수에서 능력치에 더하는 값: 내 성적과 신뢰 */
export const moveBonus = (world: World): number => evalBonus(world) + trustBonus(world)

/** 승강 판단용 내 성적 보정: 올 시즌 기록을 레벨별로 나눠 지금 레벨에 맞게 깎은 뒤 표본 크기로 섞는다. 레벨별 기록이 없는 예전 저장은 perfBonus. */
export function levelPerfBonus(world: World, id: string): number {
  const splits = id === world.me.playerId ? world.me.splits?.filter(s => s.year === world.year) : undefined
  if (!splits?.length) return perfBonus(world, id)
  const isP = world.players[id].position === 'P', here = LEVELS.indexOf(world.me.level)
  let total = 0, sum = 0
  for (const { level, stat } of splits) {
    const n = sample(isP, stat)
    if (!n) continue
    const raw = scored(world, id, stat, isP, baseOf(world, level)), below = here - LEVELS.indexOf(level)
    // 아래 레벨의 호성적과 윗 레벨의 부진만 깎는다
    const discounted = below > 0 ? raw > 0 : below < 0 && raw < 0
    total += n; sum += n * raw * (discounted ? LEVEL_STAT_DISCOUNT ** Math.abs(below) : 1)
  }
  return blend(world, id, total ? sum / total : 0, total, minSample(isP))
}

/** 감독이 성적을 보고 갖게 되는 신뢰 */
const trustTarget = (world: World): number => clamp(50 + levelPerfBonus(world, world.me.playerId) * TRUST_PERF.per, 10, 90)

/** 신뢰를 성적에 맞는 값으로 조금 당긴다. 올해도 지난해도 성적이 없으면 그대로 */
function followPerf(world: World, role: 'manager' | 'front', step: number): void {
  const id = world.me.playerId
  const isP = world.players[id].position === 'P', s = world.stats[id]
  if (world.prev?.[id] === undefined && !(s && sample(isP, s) >= minSample(isP))) return
  const gap = trustTarget(world) - npcOf(world, role).trust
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

/** 내 선수가 올해 뛴 레벨별 기록(낮은 레벨부터). 레벨별 기록이 없는 선수·예전 저장은 빈 배열 */
export function levelStats(world: World, id: string): { level: Level; stat: StatLine }[] {
  if (id !== world.me.playerId) return []
  const splits = world.me.splits?.filter(s => s.year === world.year) ?? []
  return LEVELS.flatMap(level => {
    const mine = splits.filter(s => s.level === level)
    if (!mine.length) return []
    const stat = emptyStat()
    for (const { stat: s } of mine) { stat.g += s.g; stat.gs += s.gs; stat.field += s.field; addBatting(stat.bat, s.bat); addPitching(stat.pitch, s.pitch) }
    return [{ level, stat }]
  })
}

/** AI에게 보내는 올 시즌 성적표: 기본 기록과 세부 지표. 기록이 없으면 빈 객체 */
export function statSheet(world: World, id: string): Record<string, string | number> {
  const levels = levelStats(world, id)
  const s = levels.length ? levels.find(x => x.level === world.me.level)?.stat : world.stats[id]
  if (!s || !s.g) return {}
  const isP = world.players[id].position === 'P', b = s.bat, p = s.pitch
  const basic: [string, string | number][] = isP
    ? [['G', s.g], ['GS', s.gs], ['W', p.w], ['L', p.l], ['SV', p.sv], ['HLD', p.hld], ['IP', Math.round(p.outs / 3 * 10) / 10], ['ERA', p.outs ? era(p).toFixed(2) : '-'],
      ['SO', p.k], ['BB', p.bb], ['HR', p.hr]]
    : [['G', s.g], ['PA', b.pa], ['AVG', b.ab ? (b.h / b.ab).toFixed(3) : '-'], ['OPS', b.ab ? ((b.h + b.bb + b.hbp) / (b.ab + b.bb + b.hbp + b.sf) + totalBases(b) / b.ab).toFixed(3) : '-'], ['HR', b.hr], ['RBI', b.rbi], ['SB', b.sb], ['BB', b.bb], ['SO', b.k]]
  return Object.fromEntries([...basic, ...metricSheet(s, isP, baseOf(world, levelOf(world, id)))])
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

/** 올 시즌 이 레벨의 기록을 한 줄로 */
export function seasonFacts(world: World): { text: string; tone: -1 | 0 | 1 } | null {
  const id = world.me.playerId, isP = world.players[id].position === 'P', sheet = statSheet(world, id)
  const score = seasonScore(world, id, world.me.level), stat = world.stats[id]
  if (!sheet.G || !stat || sample(isP, stat) < minSample(isP)) return null
  const tone = score >= 0.7 ? 1 : score <= -0.7 ? -1 : 0
  return { text: isP ? `올 시즌 ${sheet.G}경기 평균자책점 ${sheet.ERA}입니다.` : `올 시즌 ${sheet.G}경기 타율 ${String(sheet.AVG).replace(/^0\./, '.')}, OPS ${String(sheet.OPS).replace(/^0\./, '.')}입니다.`, tone }
}

/** 한 시즌 기록을 한 줄로(통보 근거용): 타자 "68경기 타율 .251, OPS .671", 투수 "16경기 평균자책점 2.45". 기록이 없으면 null */
export function lineSummary(s: StatLine | undefined, isP: boolean): { text: string; tone: -1 | 0 | 1 } | null {
  if (!s?.g || sample(isP, s) < minSample(isP)) return null
  const score = statScore(s, isP, DEFAULT_BASE), tone = score >= 0.7 ? 1 : score <= -0.7 ? -1 : 0
  if (isP) return { text: `${s.g}경기 평균자책점 ${era(s.pitch).toFixed(2)}`, tone }
  const b = s.bat, avg = b.ab ? b.h / b.ab : 0, ops = b.ab ? (b.h + b.bb + b.hbp) / (b.ab + b.bb + b.hbp + b.sf) + totalBases(b) / b.ab : 0
  return { text: `${s.g}경기 타율 ${avg.toFixed(3).replace(/^0/, '')}, OPS ${ops.toFixed(3).replace(/^0/, '')}`, tone }
}
