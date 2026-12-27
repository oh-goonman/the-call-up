import type { Player } from './types'
import { hashSeed } from './rng'
import { ARM, armSlotOf } from './arm-slot'

/**
 * 좌우 상성. 같은 손 투수를 만난 타자는 불리하고 반대 손이면 유리하다. 좌타자가 우타자보다 크게 흔들린다.
 * 값은 타자의 모든 타격 능력치에 더하는 점수다. 리그에 있는 좌우 비율로 평균이 0이 되게 맞췄다(스위치 타자는 늘 0).
 * 선수마다 상성의 크기가 달라서(0.6~1.4배) 같은 손이어도 유독 약한 선수와 안 타는 선수가 있다.
 */
export const PLATOON = {
  R: { same: -1.4, opposite: 3.6 },
  L: { same: -6.5, opposite: 2.5 },
}

/** 선수별 상성 민감도(0.6~1.4): id에서 고정으로 나온다 */
const SENS = new Map<string, number>()   // 타석마다 묻는 값이라 id별로 한 번만 해시한다
export const platoonSens = (id: string): number => {
  let v = SENS.get(id)
  if (v === undefined) SENS.set(id, v = 0.6 + 0.8 * ((hashSeed(0, 'platoon', id) % 1000) / 999))
  return v
}

/** 타자가 이 투수를 만날 때의 능력치 가감. 투수의 투구폼이 상성의 크기를 바꾼다(팔이 낮을수록 크게) */
export function platoonDelta(batter: Pick<Player, 'id' | 'bats'>, pitcher: Pick<Player, 'throws'> & Partial<Pick<Player, 'id' | 'armSlot'>>): number {
  if (batter.bats === 'S') return 0
  const p = PLATOON[batter.bats]
  return (batter.bats === pitcher.throws ? p.same : p.opposite) * platoonSens(batter.id) * ARM[armSlotOf(pitcher)].platoon
}
