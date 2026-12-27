import type { Player } from '../sim/types'
import { keysOf } from '../util'

// 타자 비중도 능력치 +10의 득실차 효과(npm run lab -- bat-ratings)에 맞춘다: 파워가 가장 크고, 주력은 주루·내야 안타·수비 범위로 크며, 송구는 작다
export const BAT_W = { contact: 0.22, power: 0.31, eye: 0.13, speed: 0.18, fielding: 0.11, arm: 0.05 } as const
// 능력치 +10의 실점 효과(npm run lab -- ratings)에 맞춘 비중. 체력은 경기 마지막 몇 타자의 피로에만 작용해 실점 효과가 작으므로(+10에 약 −0.06) 낮게 두고,
// 선발 자격과 이닝 소화로 가치를 갖는다
export const PITCH_W = { stuff: 0.27, velocity: 0.21, movement: 0.21, control: 0.13, command: 0.14, stamina: 0.04 } as const

/** 타자 가치(반올림 없음). */
export const hitterValue = (p: Player): number =>
  keysOf(BAT_W).reduce((s, k) => s + p.bat[k] * BAT_W[k], 0)

/** 투수 가치(반올림 없음). 투수가 아니면 0. */
export const pitcherValue = (p: Player): number =>
  p.pitch ? keysOf(PITCH_W).reduce((s, k) => s + p.pitch![k] * PITCH_W[k], 0) : 0

export const overall = (p: Player): number => (p.position === 'P' ? pitcherValue(p) : hitterValue(p))
