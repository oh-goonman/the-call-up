import { gradeValue } from '../sim/grade'
import { MAIN_FAMILY, OTHER_PROF, PITCH_INFO, PROF, type PitchType } from '../sim/repertoire'
import type { BatterStyles, FieldPosition, PitcherStyles, Position } from '../sim/types'

/** 선수를 만들 때 숙련도를 등급 포인트(1 미숙 ~ 5 능숙)로 나눠 준다. 배분값이 없으면 기본 배분이고, 스타일 추가 1포인트는 bonusOn을 줄 때만 붙는다 */
export type Plan<K extends string> = {
  keys: K[]                        // 배분할 수 있는 자리·구종
  points: Record<K, number>        // 추가 포인트를 빼고 나눈 값
  budget: number; min: number; max: number
  eligible: K[]                    // 추가 1포인트를 줄 수 있는 곳
  bonusOn?: K
}

/** 고른 포지션 수(주 포지션 포함 1~3)별 총 포인트 */
export const POS_BUDGET: Record<1 | 2 | 3, number> = { 1: 5, 2: 8, 3: 12 }
const INFIELD = ['1B', '2B', '3B', 'SS']
/** 수비 위치의 묶음: 포수, 내야, 외야 */
export const posGroup = (p: FieldPosition): 'C' | 'IF' | 'OF' => (p === 'C' ? 'C' : INFIELD.includes(p) ? 'IF' : 'OF')
/** 주 포지션과 다른 묶음은 한 등급 낮다. 지명타자는 수비 묶음이 없어 모두 같은 묶음으로 본다 */
export const farFrom = (main: Position, p: FieldPosition): boolean => main !== 'DH' && main !== 'P' && posGroup(main) !== posGroup(p)

const BONUS_SPOTS: Partial<Record<NonNullable<BatterStyles['s5']>, FieldPosition[]>> = {
  runner: ['LF', 'CF', 'RF', '2B', 'SS'], cannon: ['C', '3B', 'SS', 'RF'],
  defender: ['C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF'],
}

/** 포지션 배분. positions의 처음이 주 포지션이고 지명타자가 주 포지션이면 추가 포지션은 기본값으로 고정한다 */
export function posPlan(positions: Position[], s5: BatterStyles['s5'], points?: Partial<Record<FieldPosition, number>>, bonusOn?: string): Plan<FieldPosition> {
  const main = positions[0], n = Math.max(1, Math.min(3, positions.length)) as 1 | 2 | 3
  const keys = positions.filter((p): p is FieldPosition => p !== 'DH' && p !== 'P')
  const budget = main === 'DH' ? 4 * keys.length : POS_BUDGET[n]
  const each = n === 1 ? 5 : 4
  const base = Object.fromEntries(keys.map(k => [k, main === 'DH' ? 4 : each])) as Record<FieldPosition, number>
  const spots = BONUS_SPOTS[s5 ?? 'balanced'] ?? (main === 'DH' || main === 'P' ? [] : [main])
  const plan: Plan<FieldPosition> = { keys, points: base, budget, min: 2, max: 5, eligible: keys.filter(k => spots.includes(k)) }
  if (points) plan.points = Object.fromEntries(keys.map(k => [k, points[k] ?? base[k]])) as Record<FieldPosition, number>
  if (bonusOn && (plan.eligible as string[]).includes(bonusOn)) plan.bonusOn = bonusOn as FieldPosition
  return plan
}

/** 배분이 규칙에 맞지 않으면 이유. 주 포지션은 가장 높아야 한다 */
export function posProblem(positions: Position[], plan: Plan<FieldPosition>): string | null {
  const values = plan.keys.map(k => plan.points[k]), main = positions[0]
  if (values.some(v => !Number.isInteger(v) || v < plan.min || v > plan.max)) return '포지션 포인트가 범위를 벗어났습니다'
  if (values.reduce((a, b) => a + b, 0) !== plan.budget) return '포지션 포인트를 모두 나눠 주세요'
  if (main !== 'DH' && main !== 'P' && values.some(v => v > plan.points[main])) return '주 포지션의 숙련도가 가장 높아야 합니다'
  return null
}

const raised = <K extends string>(plan: Plan<K>, k: K): number => Math.min(plan.max, plan.points[k] + (plan.bonusOn === k ? 1 : 0))

/** 그 자리의 시작 숙련도 */
export const posSkillOf = (main: Position, plan: Plan<FieldPosition>, p: FieldPosition): number =>
  gradeValue(Math.max(1, raised(plan, p) - (p !== main && farFrom(main, p) ? 1 : 0)))

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0)

/** 주무기와 포심은 값이 정해져 있고, 나머지 구종을 배분한다. pitches는 고른 순서 */
export function pitchPlan(pitches: PitchType[], s5: NonNullable<PitcherStyles['s5']>, points?: Partial<Record<PitchType, number>>, bonusOn?: string): Plan<PitchType> & { fixed: Partial<Record<PitchType, number>> } {
  const main = MAIN_FAMILY[s5]
  const mainPitch = main ? (main === 'fastball' && pitches.includes('four') ? 'four' : pitches.find(t => PITCH_INFO[t].family === main)) : undefined
  const fixed: Partial<Record<PitchType, number>> = {}
  if (mainPitch) fixed[mainPitch] = mainPitch === 'four' ? PROF.fourMain : PROF.main
  if (pitches.includes('four') && mainPitch !== 'four') fixed.four = PROF.four
  const keys = pitches.filter(t => fixed[t] === undefined)
  // 기본: 적게 고를수록 높다. 팔색조는 보통과 숙련을 번갈아
  const each = main ? (OTHER_PROF[Math.min(3, Math.max(1, keys.length))] - 30) / 10 : 0
  const base = Object.fromEntries(keys.map((k, i) => [k, main ? each : i % 2 ? 3 : 4])) as Record<PitchType, number>
  const family = main ? keys.filter(k => PITCH_INFO[k].family === main) : []
  const plan = { keys, points: base, budget: sum(Object.values(base)), min: 1, max: 4, eligible: family.length ? family : keys, fixed } as Plan<PitchType> & { fixed: typeof fixed }
  if (points) plan.points = Object.fromEntries(keys.map(k => [k, points[k] ?? base[k]])) as Record<PitchType, number>
  if (bonusOn && (plan.eligible as string[]).includes(bonusOn)) plan.bonusOn = bonusOn as PitchType
  return plan
}

export function pitchProblem(plan: Plan<PitchType>): string | null {
  const values = plan.keys.map(k => plan.points[k])
  if (values.some(v => !Number.isInteger(v) || v < plan.min || v > plan.max)) return '구종 포인트가 범위를 벗어났습니다'
  return sum(values) === plan.budget ? null : '구종 포인트를 모두 나눠 주세요'
}

/** 고른 구종의 시작 숙련도 */
export function pitchProf(plan: ReturnType<typeof pitchPlan>, pitches: PitchType[]): Partial<Record<PitchType, number>> {
  return Object.fromEntries(pitches.map(t => [t, plan.fixed[t] ?? gradeValue(raised(plan, t))]))
}

/** 그 자리를 value 포인트로 바꿀 수 있는가. main(주 포지션)을 주면 다른 자리는 주 포지션을 넘지 못하고, 추가 포인트까지 상한을 넘지 못한다 */
export function canSet<K extends string>(plan: Plan<K>, k: K, value: number, main?: K): boolean {
  if (value < plan.points[k]) return value >= plan.min && (k !== main || plan.keys.every(o => o === k || plan.points[o] <= value))
  const left = plan.budget - sum(plan.keys.map(x => plan.points[x]))
  return value - plan.points[k] <= left && value + (plan.bonusOn === k ? 1 : 0) <= plan.max && (main === undefined || k === main || value <= plan.points[main])
}

/** 추가 포인트가 실제로 올릴 수 있는 첫 자리(화면의 기본값) */
export const defaultBonus = <K extends string>(plan: Plan<K>): K | undefined => plan.eligible.find(k => plan.points[k] < plan.max)
