import { npcOf } from '../npc/state'
import { clubLog } from './form'
import { DEFAULT_BASE, era, hitterScore, metricSheet, statScore, totalBases, type Baseline } from './metrics'
import { LEVELS, type Level } from '../data/teams'
import { LEVEL_STAT_DISCOUNT, TRUST_BONUS_MAX, LINEUP_RECENT_PA } from './rules'
import { addBatting, emptyStat, type ClubKey, type StatLine, type World } from './world'

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x))

/** 표본 크기(타자 타석, 투수 아웃)와 그 최소치 */
const sample = (isP: boolean, s: StatLine): number => (isP ? s.pitch.outs : s.bat.pa)
const minSample = (isP: boolean): number => (isP ? 45 : 60)
/** 올 시즌과 지난 시즌을 섞는 비율 */
const NOW_WEIGHT = 0.7

/** 선수가 지금 속한 레벨. 소속이 없으면(FA) 메이저로 본다 */
export function levelOf(world: World, id: string): Level {
  for (const key in world.clubs) if (world.clubs[key as ClubKey].includes(id)) return key.slice(key.indexOf(':') + 1) as Level
  return 'MLB'
}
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

/** 올 시즌 지표로 만든 성적 점수(지난 시즌 제외). 표본이 작으면 0 */
export function seasonScore(world: World, id: string, level?: Level): number {
  const isP = world.players[id].position === 'P', s = world.stats[id]
  return s && sample(isP, s) >= minSample(isP) ? statScore(s, isP, baseOf(world, level ?? levelOf(world, id))) : 0
}

/** 성적 보정(−4~4): 올 시즌 지표와 지난 시즌 점수. 월드를 바꾸지 않는다. */
export function perfBonus(world: World, id: string, level?: Level): number {
  const isP = world.players[id].position === 'P', s = world.stats[id]
  const count = s ? sample(isP, s) : 0
  return blend(world, id, count ? statScore(s!, isP, baseOf(world, level ?? levelOf(world, id))) : 0, count, minSample(isP))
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

/** 승강 점수에 들어가는 감독·프런트 신뢰 보정 */
export function trustBonus(world: World): number {
  const t = (npcOf(world, 'manager').trust + npcOf(world, 'front').trust) / 2
  return (t - 50) / 50 * TRUST_BONUS_MAX
}

/** 승강 점수에서 능력치에 더하는 값: 내 성적과 신뢰 */
export const moveBonus = (world: World): number => levelPerfBonus(world, world.me.playerId) + trustBonus(world)

/** 승강 판단용 내 성적 보정: 올 시즌 기록을 레벨별로 나눠 지금 레벨에 맞게 깎은 뒤 표본 크기로 섞는다. 레벨별 기록이 없는 예전 저장은 perfBonus. */
export function levelPerfBonus(world: World, id: string): number {
  const splits = id === world.me.playerId ? world.me.splits?.filter(s => s.year === world.year) : undefined
  if (!splits?.length) return perfBonus(world, id)
  const isP = world.players[id].position === 'P', here = LEVELS.indexOf(world.me.level)
  let total = 0, sum = 0
  for (const { level, stat } of splits) {
    const n = sample(isP, stat)
    if (!n) continue
    const raw = statScore(stat, isP, baseOf(world, level)), below = here - LEVELS.indexOf(level)
    // 아래 레벨의 호성적과 윗 레벨의 부진만 깎는다
    const discounted = below > 0 ? raw > 0 : below < 0 && raw < 0
    total += n; sum += n * raw * (discounted ? LEVEL_STAT_DISCOUNT ** Math.abs(below) : 1)
  }
  return blend(world, id, total ? sum / total : 0, total, minSample(isP))
}

/** AI에게 보내는 올 시즌 성적표: 기본 기록과 세부 지표. 기록이 없으면 빈 객체 */
export function statSheet(world: World, id: string): Record<string, string | number> {
  const s = world.stats[id]
  if (!s || !s.g) return {}
  const isP = world.players[id].position === 'P', b = s.bat, p = s.pitch
  const basic: [string, string | number][] = isP
    ? [['G', s.g], ['GS', s.gs], ['W', p.w], ['L', p.l], ['SV', p.sv], ['HLD', p.hld], ['IP', Math.round(p.outs / 3 * 10) / 10], ['ERA', p.outs ? era(p).toFixed(2) : '-'], ['SO', p.k], ['BB', p.bb], ['HR', p.hr]]
    : [['G', s.g], ['PA', b.pa], ['AVG', b.ab ? (b.h / b.ab).toFixed(3) : '-'], ['OPS', b.ab ? ((b.h + b.bb + b.hbp) / (b.ab + b.bb + b.hbp + b.sf) + totalBases(b) / b.ab).toFixed(3) : '-'], ['HR', b.hr], ['RBI', b.rbi], ['SB', b.sb], ['BB', b.bb], ['SO', b.k]]
  return Object.fromEntries([...basic, ...metricSheet(s, isP, baseOf(world, levelOf(world, id)))])
}

/** 면담에서 근거로 드는 지표 하나. 표본이 작으면 null */
export function headline(world: World, id: string): string | null {
  const isP = world.players[id].position === 'P', s = world.stats[id]
  if (!s || sample(isP, s) < minSample(isP)) return null
  const name = isP ? 'ERA+' : 'wRC+'
  return `${name} ${Object.fromEntries(metricSheet(s, isP, baseOf(world, levelOf(world, id))))[name]}`
}
