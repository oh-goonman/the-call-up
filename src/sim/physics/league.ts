/**
 * 리그 환경(레벨·시즌·규칙 통보)을 새 투타 엔진의 물리 원인으로 옮긴다. 결과 확률에는 곱하지 않는다.
 * bb → ABS 존(심판 존) 크기, k → 타자의 타이밍 오차, hr → 타구가 뻗는 정도, hit → 야수의 첫발.
 */
import type { Env } from '../env'
import type { Men } from './field'

export const LEAGUE_PHYS = { zone: 6, timing: 3, lag: 0.5 }   // zone: ln(bb)마다 좁아지는 cm. timing: k의 지수. lag: ln(hit)마다 야수가 늦는 초

export const zoneShrink = (env: Env): number => LEAGUE_PHYS.zone * Math.log(env.bb)
export const timingOf = (env: Env): number => env.k ** LEAGUE_PHYS.timing
export function leagueMen(men: Men, env: Env): Men {
  const lag = LEAGUE_PHYS.lag * Math.log(env.hit)
  if (!lag) return men
  const out: Men = {}
  for (const k of Object.keys(men) as (keyof Men)[]) out[k] = { ...men[k]!, lag: (men[k]!.lag ?? 0) + lag }
  return out
}
