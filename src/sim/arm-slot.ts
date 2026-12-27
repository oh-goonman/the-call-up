import type { Player } from './types'
import type { PitchType } from './repertoire'
import { hashSeed } from './rng'

/**
 * 투구폼(팔 각도). 투수마다 하나이고 커리어 내내 바뀌지 않는다.
 * 스리쿼터가 기준(모든 효과 1)이고, 팔이 낮을수록 땅볼이 늘고 좌우 상성이 커진다. 폼마다 잘 맞는 구종이 다르다.
 * AI 투수는 선수 id에서 정해 저장하지 않는다(생성 난수 흐름을 건드리지 않는다). 내 투수는 생성할 때 고른다.
 */
export type ArmSlot = 'over' | 'three' | 'side' | 'under'
export const ARM_SLOTS: ArmSlot[] = ['over', 'three', 'side', 'under']
export const ARM_KO: Record<ArmSlot, string> = { over: '오버핸드', three: '스리쿼터', side: '사이드암', under: '언더핸드' }
export const ARM_DESC: Record<ArmSlot, string> = {
  over: '높은 타점에서 내리꽂는다. 포심·커브·스플리터가 살고 뜬공이 많다. 좌우를 덜 탄다.',
  three: '가장 흔한 폼. 특별히 잘 맞거나 안 맞는 구종이 없다.',
  side: '옆에서 던진다. 투심·슬라이더·스위퍼가 살고 땅볼이 많다. 같은 손 타자에 강하고 반대 손 타자에 약하다.',
  under: '아래에서 퍼 올린다. 투심·체인지업이 살고 땅볼이 아주 많다. 좌우를 가장 크게 탄다.',
}
/** 리그 분포(%): 스탯캐스트 팔 각도 분포를 네 구간으로 나눈 값 */
export const ARM_SHARE: Record<ArmSlot, number> = { over: 15, three: 68, side: 14, under: 3 }

/** 폼별 효과. platoon 좌우 상성 배수, gb·fb 땅볼·뜬공 배수, mph 표시 구속 가감(결과에는 쓰지 않음), fit 구종별 위력 가감(능력치 점수) */
export const ARM = {
  over:  { platoon: 0.8,  gb: 0.95, fb: 1.05, mph: 0.5, fit: { four: 2, curve: 2, splitter: 1, fork: 1, two: -1, sweeper: -2 } },
  three: { platoon: 1,    gb: 1,    fb: 1,    mph: 0,   fit: {} },
  side:  { platoon: 1.35, gb: 1.02, fb: 0.98, mph: -2,  fit: { two: 1, slider: 1, sweeper: 1, four: -3, curve: -3, splitter: -2, fork: -2, change: -2 } },
  under: { platoon: 1.6,  gb: 1.06, fb: 0.94, mph: -6,  fit: { two: 1, change: 1, four: -4, curve: -3, slider: -2, splitter: -2, fork: -2, sweeper: -2 } },
} as Record<ArmSlot, { platoon: number; gb: number; fb: number; mph: number; fit: Partial<Record<PitchType, number>> }>

/** id로 정하는 폼(분포대로) */
const SLOT = new Map<string, ArmSlot>()   // 타석마다 묻는 값이라 id별로 한 번만 해시한다
export function slotFromId(id: string): ArmSlot {
  let v = SLOT.get(id)
  if (v === undefined) SLOT.set(id, v = slotOfHash(id))
  return v
}
function slotOfHash(id: string): ArmSlot {
  let u = hashSeed(0, 'arm', id) % 100
  for (const s of ARM_SLOTS) { if (u < ARM_SHARE[s]) return s; u -= ARM_SHARE[s] }
  return 'three'
}
/** 투수의 폼. 저장된 값이 없으면 id로 정한다. id도 없으면 스리쿼터 */
export const armSlotOf = (p: Partial<Pick<Player, 'id' | 'armSlot'>>): ArmSlot => p.armSlot ?? (p.id ? slotFromId(p.id) : 'three')
/** AI가 구종을 고를 때의 가중치: 잘 맞으면 2배, 안 맞으면 절반 */
export const fitWeight = (slot: ArmSlot, t: PitchType): number => { const f = ARM[slot].fit[t] ?? 0; return f > 0 ? 2 : f < 0 ? 0.5 : 1 }
