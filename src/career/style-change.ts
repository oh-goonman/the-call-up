import { BASE_DIST, BATTER_STYLES, PITCHER_STYLES } from '../sim/styles'
import type { BatRating, BatterStyles, PitcherStyles, PitchRating } from '../sim/types'
import { jitterDist } from './generate'
import { OFFSEASON } from './rules'
import { MENTAL_STYLES } from './style'
import { worldRng, type CareerStyle, type World } from './world'

// chat.ts가 import한다. perf까지 도는 순환이 생기지 않게 가벼운 모듈만 가져온다
export function changeStyle(world: World, axis: 's1' | 's2' | 's3' | 's4' | 's5', value: string): { ok: boolean; reason?: string } {
  if (world.phase !== 'offseason' || world.offseasonWeek >= OFFSEASON.camp) return { ok: false, reason: '플레이스타일은 스프링캠프 시작 전까지만 바꿀 수 있습니다' }
  if (world.me.styleChanged[axis]) return { ok: false, reason: '이번 비시즌에 이미 이 축을 바꿨습니다' }
  if (axis === 's4') {
    if (!Object.prototype.hasOwnProperty.call(MENTAL_STYLES, value)) return { ok: false, reason: '올바른 스타일이 아닙니다' }
    if (world.me.careerStyle === value) return { ok: false, reason: '이미 그 스타일입니다' }
    world.me.careerStyle = value as CareerStyle
    world.me.styleChanged.s4 = true
    return { ok: true }
  }
  const p = world.players[world.me.playerId]
  const pitcher = p.position === 'P'
  const table = pitcher ? PITCHER_STYLES[axis] : BATTER_STYLES[axis]
  if (!Object.prototype.hasOwnProperty.call(table, value)) return { ok: false, reason: '올바른 스타일이 아닙니다' }
  const cur = pitcher ? p.pitchStyles![axis] : p.batStyles[axis] ?? 'balanced' // 비어 있는 것은 5축뿐
  if (cur === value) return { ok: false, reason: '이미 그 스타일입니다' }
  if (pitcher) p.pitchStyles = { ...p.pitchStyles!, [axis]: value } as PitcherStyles
  else p.batStyles = { ...p.batStyles, [axis]: value } as BatterStyles
  const s1 = pitcher ? PITCHER_STYLES.s1[p.pitchStyles!.s1].dist : BATTER_STYLES.s1[p.batStyles.s1].dist
  if (axis !== 's5') p.dist = jitterDist(worldRng(world), { ...BASE_DIST, ...s1 })
  world.me.styleChanged[axis] = true
  return { ok: true }
}
