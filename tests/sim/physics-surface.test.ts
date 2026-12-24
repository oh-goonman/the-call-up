import { describe, expect, it } from 'vitest'
import { createRng } from '../../src/sim/rng'
import { drawBall } from '../../src/sim/physics/batted'
import { flightOf } from '../../src/sim/physics/flight'
import { longMod, longSurface } from '../../src/sim/physics/hit-surface'
import type { BattedBallType, Quality } from '../../src/sim/types'

const TYPES: BattedBallType[] = ['GB', 'LD', 'FB', 'PU'], QS: Quality[] = ['weak', 'medium', 'hard', 'barrel']
const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length

describe('장타 곡면(변조)', () => {
  it('칸마다 장타 변조의 평균이 1이다', () => {
    const rng = createRng(777)
    for (const t of TYPES) for (const q of QS) {
      const balls = Array.from({ length: 6000 }, () => drawBall(rng, t, q, 'CF', 50))
      const air = balls.filter(b => b.la >= 8).map(b => ({ ...b, range0: flightOf(b.ev, b.la, 1, 0).range }))
      if (air.length > 500) { const m = mean(air.map(b => longMod(t, q, 'CF', b))); expect(m).toBeGreaterThan(0.96); expect(m).toBeLessThan(1.04) }
    }
  })
  it('방향: 비거리↑ 장타↑', () => {
    expect(longSurface(380)).toBeGreaterThan(longSurface(280)); expect(longSurface(280)).toBeGreaterThan(longSurface(180))
  })
  it('내야 구역·땅볼의 장타 변조는 없다', () => {
    expect(longMod('GB', 'hard', 'SS', { ev: 100, la: -5, sa: 33, dist: 0 })).toBe(1)
    expect(longMod('LD', 'hard', 'SS', { ev: 100, la: 15, sa: 33, dist: 140 })).toBe(1)
  })
})
