/**
 * 리그 환경(레벨·시즌·규칙 통보)을 새 투타 엔진의 물리 원인으로 옮긴다. 결과 확률에는 곱하지 않는다.
 * bb → 공이 흩어지는 폭(마운드·공·환경에 익숙지 않은 정도), k → 타자의 타이밍 오차, hr → 타구가 뻗는 정도, hit → 야수의 첫발.
 */
import type { Env } from '../env'
import type { Men } from './field'
import { carryShift } from './park'

export const LEAGUE_PHYS = { scatter: 0.5, timing: 3, lag: 0.5 }   // scatter: bb의 지수. timing: k의 지수. lag: ln(hit)마다 야수가 늦는 초

/** 환경이 중립일 때의 메이저 값(lab levels로 맞춘 값). env는 여기에 곱한다 */
export const MLB_BASE = { k: 0.895, bb: 1.016, hr: 0.739, hit: 1.125 }

export const scatterOf = (env: Env): number => (env.bb * MLB_BASE.bb) ** LEAGUE_PHYS.scatter
export const timingOf = (env: Env): number => (env.k * MLB_BASE.k) ** LEAGUE_PHYS.timing
export const carryOf = (env: Env): number => carryShift(env.hr * MLB_BASE.hr)
export function leagueMen(men: Men, env: Env): Men {
  const lag = LEAGUE_PHYS.lag * Math.log(env.hit * Math.sqrt(env.xbh) * MLB_BASE.hit)
  if (!lag) return men
  const out: Men = {}
  for (const k of Object.keys(men) as (keyof Men)[]) out[k] = { ...men[k]!, lag: (men[k]!.lag ?? 0) + lag }
  return out
}
