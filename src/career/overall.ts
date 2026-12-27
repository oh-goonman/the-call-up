import type { Player } from '../sim/types'
import { keysOf } from '../util'

const BAT_W = { contact: 0.25, power: 0.25, eye: 0.15, speed: 0.10, fielding: 0.15, arm: 0.10 } as const
// 능력치 +10의 실점 효과(npm run lab -- ratings)에 맞춘 비중. 체력은 경기 마지막 몇 타자의 피로에만 작용해 실점 효과가 작으므로(+10에 약 −0.06) 낮게 두고,
// 선발 자격과 이닝 소화로 가치를 갖는다(2026-12, 옛 값 구위 0.25·구속 0.2·무브먼트 0.2·제구 0.12·커맨드 0.13·체력 0.1)
export const PITCH_W = { stuff: 0.27, velocity: 0.21, movement: 0.21, control: 0.13, command: 0.14, stamina: 0.04 } as const

/** 타자 가치(반올림 없음). */
export const hitterValue = (p: Player): number =>
  keysOf(BAT_W).reduce((s, k) => s + p.bat[k] * BAT_W[k], 0)

/** 투수 가치(반올림 없음). 투수가 아니면 0. */
export const pitcherValue = (p: Player): number =>
  p.pitch ? keysOf(PITCH_W).reduce((s, k) => s + p.pitch![k] * PITCH_W[k], 0) : 0

export const overall = (p: Player): number => (p.position === 'P' ? pitcherValue(p) : hitterValue(p))
