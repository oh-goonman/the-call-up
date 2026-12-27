import { expect, test } from 'vitest'
import { athlete, bat, gameNet, leagueSides, mapSide, pit } from '../../lab/style-variants'
import type { Player } from '../../src/sim/types'

// 수비·주루·체력의 가치는 타석 한 번의 기록에 안 나오므로, 한 팀 전원이 그 스타일일 때 경기당 득실차로 균형을 본다.
// 기존 1축 스타일은 평균 팀 대비 -0.28 ~ +0.15이다. 새 스타일이 그 범위를 크게 벗어나면 고르는 사람이 없거나 모두 고르게 된다

/** 경기당 득실차. 같은 경기 번호는 같은 난수로 시작한다 */
function net(f?: (p: Player) => Player, games = 2500): number {
  let d = 0, n = 0
  for (let g = 0; g < 8; g++) {
    const { h, a } = leagueSides(g), mine = f ? mapSide(h, f) : h
    for (let i = 0; i < games; i++) { d += gameNet(mine, a, g, i); n++ }
  }
  return d / n
}

test('1축·5축 스타일은 한 팀 전원이 골라도 경기당 득실차가 평균 팀 대비 ±0.35 안', () => {
  const base = net()
  for (const s of ['power', 'contact', 'eye', 'gap', 'slugEye', 'allround'] as const) expect(Math.abs(net(bat(s)) - base), s).toBeLessThan(0.35)
  for (const s of ['runner', 'defender', 'cannon'] as const) expect(Math.abs(net(athlete(s)) - base), s).toBeLessThan(0.35)
  for (const s of ['power', 'command', 'funky', 'groundball', 'flyball', 'eater', 'doctorK'] as const) expect(Math.abs(net(pit(s)) - base), s).toBeLessThan(0.35)
}, 1500000)
