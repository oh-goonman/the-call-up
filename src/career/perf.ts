import type { World } from './world'

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x))

/** 타자 OPS·투수 평균자책으로 만든 성적 보정(−4~4). 표본이 작거나 기록이 없으면 0. 월드를 바꾸지 않는다. */
export function perfBonus(world: World, id: string): number {
  const p = world.players[id], s = world.stats[id]
  if (!s) return 0
  if (p.position === 'P') return s.pitch.outs >= 45 ? clamp((4.1 - (s.pitch.r * 27) / s.pitch.outs) * 2, -4, 4) : 0
  const b = s.bat
  if (b.pa < 60) return 0
  const obpDen = b.ab + b.bb + b.hbp + b.sf
  const obp = obpDen ? (b.h + b.bb + b.hbp) / obpDen : 0
  const slg = b.ab ? (b.h - b.d - b.t - b.hr + 2 * b.d + 3 * b.t + 4 * b.hr) / b.ab : 0
  return clamp((obp + slg - 0.72) * 20, -4, 4)
}
