import { expect, test } from 'vitest'
import { createRng } from '../../src/sim/rng'
import { simulateGame } from '../../src/sim/game'
import { indoor, makeSide } from '../support/sim'

test('휴식이 덜 끝난 투수는 다른 투수를 다 쓴 뒤에만 올라온다', () => {
  const rng = createRng(1)
  let appeared = 0
  for (let i = 0; i < 300; i++) {
    const home = makeSide(rng, 'NYM', { bullpen: 6 }), away = makeSide(rng, 'BOS', { bullpen: 6 })
    const [tired, ...others] = home.bullpen
    home.plan.roles = Object.fromEntries(home.bullpen.map((p, k) => [p.id, k === 0 ? 'setup' : k === 1 ? 'closer' : 'middle']))
    home.plan.closerId = others[0].id
    const r = simulateGame({ home, away, weather: indoor, postseason: false, unrested: { [tired.id]: true } }, rng)
    if (!r.pitching[tired.id]) continue
    appeared++
    expect(others.filter(p => !r.pitching[p.id] && p.id !== others[0].id)).toEqual([])
  }
  expect(appeared).toBeGreaterThan(0)
})
