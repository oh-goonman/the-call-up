import { expect, test } from 'vitest'
import { simulateGame, type TeamGameSide } from '../../src/sim/game'
import { createRng } from '../../src/sim/rng'
import { indoor, makeSide } from './fixtures'

/** A의 투수들에게 연투 일수를 주고 A의 실점과 투수별 등판 수를 센다 */
function games(consec: (a: TeamGameSide) => Record<string, number>, n = 3000) {
  const [a, b] = [makeSide(createRng(1), 'LAD'), makeSide(createRng(2), 'SF')]
  const rng = createRng(99), app: Record<string, number> = {}, given = consec(a)
  let ra = 0
  for (let i = 0; i < n; i++) {
    const home = i % 2 === 0
    const g = simulateGame({ home: home ? a : b, away: home ? b : a, weather: indoor, postseason: false, consec: given }, rng)
    ra += home ? g.awayRuns : g.homeRuns
    for (const p of a.bullpen) if (g.pitching[p.id]) app[p.id] = (app[p.id] ?? 0) + 1
  }
  return { ra: ra / n, plan: a.plan, app: (id: string) => app[id] ?? 0 }
}
const all = (days: number) => (a: TeamGameSide) => Object.fromEntries([a.startingPitcher, ...a.bullpen].map(p => [p.id, days]))

test('연투한 투수는 더 내주고, 3일째는 이틀째보다 더 내준다', () => {
  const [rest, two, three] = [0, 1, 2].map(d => games(all(d)).ra)
  expect(two).toBeGreaterThan(rest + 0.05)
  expect(three).toBeGreaterThan(two + 0.1)
}, 60000)

test('이틀째인 투수보다 쉰 투수를 먼저 낸다', () => {
  const base = games(() => ({})), second = base.plan.setupIds[0]
  const tired = games(() => ({ [second]: 1 }))
  expect(tired.app(second)).toBeLessThan(base.app(second) * 0.9) // 필승조 자리가 아닌 때에도 나오므로 조금만 준다
}, 60000)

test('3일째는 마무리와 필승조만, 3점 차 이내에서 낸다', () => {
  const base = games(() => ({})), { closerId, setupIds, bullpenOrder } = base.plan
  const setup = setupIds[0], other = bullpenOrder.slice(3, -1).sort((x, y) => base.app(y) - base.app(x))[0]
  const r = games(() => ({ [closerId!]: 2, [setup]: 2, [other]: 2 }))
  expect(base.app(other)).toBeGreaterThan(300)
  expect(r.app(other)).toBeLessThan(base.app(other) * 0.1) // 추격조 3일째는 남은 투수가 없을 때만
  expect(r.app(closerId!)).toBeGreaterThan(base.app(closerId!) * 0.8) // 세이브 상황에는 그대로 나온다
  expect(r.app(setup)).toBeGreaterThan(100)
  expect(r.app(setup)).toBeLessThan(base.app(setup) * 0.6)
}, 60000)
