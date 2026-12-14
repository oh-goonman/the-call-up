import { npcOf } from '../npc/state'
import { clubLog } from './form'
import { LEVELS } from '../data/teams'
import { LEVEL_STAT_DISCOUNT, TRUST_BONUS_MAX, LINEUP_RECENT_PA } from './rules'
import { emptyStat, type StatLine, type World } from './world'

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x))

/** 표본 크기(타자 타석, 투수 아웃)와 그 최소치를 따지지 않은 성적 보정(−4~4) */
const sample = (isP: boolean, s: StatLine): number => (isP ? s.pitch.outs : s.bat.pa)
const minSample = (isP: boolean): number => (isP ? 45 : 60)
function rawBonus(isP: boolean, s: StatLine): number {
  if (isP) return clamp((4.1 - (s.pitch.r * 27) / s.pitch.outs) * 2, -4, 4)
  const b = s.bat
  const obpDen = b.ab + b.bb + b.hbp + b.sf
  const obp = obpDen ? (b.h + b.bb + b.hbp) / obpDen : 0
  const slg = b.ab ? (b.h - b.d - b.t - b.hr + 2 * b.d + 3 * b.t + 4 * b.hr) / b.ab : 0
  return clamp((obp + slg - 0.72) * 20, -4, 4)
}

/** 시범경기 성적 점수(−4~4). 경기가 적어 최소 표본(타석 40, 아웃 30)을 낮춘다 */
export const springScore = (isP: boolean, s: StatLine): number => (sample(isP, s) >= (isP ? 30 : 40) ? rawBonus(isP, s) : 0)

/** 타자 OPS·투수 평균자책으로 만든 성적 보정(−4~4). 표본이 작거나 기록이 없으면 0. 월드를 바꾸지 않는다. */
export function perfBonus(world: World, id: string): number {
  const isP = world.players[id].position === 'P', s = world.stats[id]
  return s && sample(isP, s) >= minSample(isP) ? rawBonus(isP, s) : 0
}

/** 지금 클럽의 최근 타석으로 만든 내 타자 성적 보정(−4~4). 타석이 적으면 그만큼 줄인다. */
export function recentBonus(world: World): number {
  const stat = emptyStat()
  for (const e of [...clubLog(world)].reverse()) {
    if (stat.bat.pa >= LINEUP_RECENT_PA) break
    if (e.bat) for (const k of Object.keys(stat.bat) as (keyof typeof stat.bat)[]) stat.bat[k] += e.bat[k] ?? 0
  }
  return stat.bat.pa ? rawBonus(false, stat) * Math.min(1, stat.bat.pa / LINEUP_RECENT_PA) : 0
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
    const raw = rawBonus(isP, stat), below = here - LEVELS.indexOf(level)
    // 아래 레벨의 호성적과 윗 레벨의 부진만 깎는다
    const discounted = below > 0 ? raw > 0 : below < 0 && raw < 0
    total += n; sum += n * raw * (discounted ? LEVEL_STAT_DISCOUNT ** Math.abs(below) : 1)
  }
  return total >= minSample(isP) ? sum / total : 0
}
