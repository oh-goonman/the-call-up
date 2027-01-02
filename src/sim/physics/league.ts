/**
 * 리그 환경(레벨·시즌·규칙 통보)을 새 투타 엔진의 물리 원인으로 옮긴다. 결과 확률에는 곱하지 않는다.
 * bb → ABS 존(심판 존) 크기, k → 타자의 타이밍 오차, hr → 타구가 뻗는 정도, hit → 야수의 첫발.
 */
import type { Env } from '../env'
import type { Men } from './field'
import { carryShift } from './park'

export const LEAGUE_PHYS = { zone: 6, timing: 3, lag: 0.5 }   // zone: ln(bb)마다 좁아지는 cm. timing: k의 지수. lag: ln(hit)마다 야수가 늦는 초

/** 환경이 중립일 때의 메이저 값(lab levels로 맞춘 값). env는 여기에 곱한다 */
export const MLB_BASE = { k: 1.076, bb: 0.84, hr: 1.055, hit: 0.997 }

export const zoneShrink = (env: Env): number => LEAGUE_PHYS.zone * Math.log(env.bb * MLB_BASE.bb)
export const timingOf = (env: Env): number => (env.k * MLB_BASE.k) ** LEAGUE_PHYS.timing
export const carryOf = (env: Env): number => carryShift(env.hr * MLB_BASE.hr)
export function leagueMen(men: Men, env: Env): Men {
  const lag = LEAGUE_PHYS.lag * Math.log(env.hit * MLB_BASE.hit)
  if (!lag) return men
  const out: Men = {}
  for (const k of Object.keys(men) as (keyof Men)[]) out[k] = { ...men[k]!, lag: (men[k]!.lag ?? 0) + lag }
  return out
}
