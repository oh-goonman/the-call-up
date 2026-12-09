import type { Player } from '../sim/types'

const BAT_W = { contact: 0.25, power: 0.25, eye: 0.15, speed: 0.10, fielding: 0.15, arm: 0.10 } as const
const PITCH_W = { stuff: 0.25, velocity: 0.20, movement: 0.20, control: 0.25, stamina: 0.10 } as const

/** 타자 가치(반올림 없음). */
export const hitterValue = (p: Player): number =>
  (Object.keys(BAT_W) as (keyof typeof BAT_W)[]).reduce((s, k) => s + p.bat[k] * BAT_W[k], 0)

/** 투수 가치(반올림 없음). 투수가 아니면 0. */
export const pitcherValue = (p: Player): number =>
  p.pitch ? (Object.keys(PITCH_W) as (keyof typeof PITCH_W)[]).reduce((s, k) => s + p.pitch![k] * PITCH_W[k], 0) : 0

export const overall = (p: Player): number => (p.position === 'P' ? pitcherValue(p) : hitterValue(p))
