import { NEUTRAL } from '../../src/sim/env'
import { expect, test } from 'vitest'
import { simulateGame, type GameInput } from '../../src/sim/game'
import { createRng } from '../../src/sim/rng'
import { indoor, makeSide } from '../support/sim'

/**
 * simulateGame을 나눠도 결과가 한 글자도 바뀌지 않는지 지키는 시험.
 * 시나리오마다 같은 시드로 경기를 여러 번 돌려 결과와 난수 상태의 해시를 비교한다.
 * 규칙이나 밸런스를 일부러 바꿨다면 아래 GOLDEN을 새 값으로 고친다.
 */
const rain = { tempC: 12, windOut: 6, rain: true, indoor: false }
const scenarios: Record<string, (i: number) => Partial<GameInput>> = {
  basic: () => ({}),
  postseason: () => ({ postseason: true }),
  sevenInnings: () => ({ innings: 7 }),
  exhibition: () => ({ exhibition: true }),
  rainStop: i => ({ weather: rain, stopAfter: 3 + (i % 4) }),
  resume: () => ({ resume: { inning: 5, home: 2, away: 3, winner: null, loser: null } }),
  boost: () => ({ boost: { id: 'x', amount: 15 } }),
  env: () => ({ env: { ...NEUTRAL, sb: 1.4, wp: 1.3, err: 1.5 }, running: { speed: 42 }, starterScale: 0.8 }),
  hurt: i => ({ hurt: (_p, pitching, pitches, inning) => (pitching ? pitches > 60 && (i + inning) % 3 === 0 : (i + inning) % 7 === 0) }),
}

/** FNV-1a 32비트: 같은 글이면 같은 값이면 충분하다 */
const fnv = (h: number, s: string): number => { for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0; return h }

function run(name: string, patch: (i: number) => Partial<GameInput>): string {
  let h = 2166136261
  for (let i = 0; i < 12; i++) {
    const home = makeSide(createRng(100 + i), 'H', { bench: 4, bullpen: 8 }), away = makeSide(createRng(200 + i), 'A', { bench: 5, bullpen: 7 })
    const condition: Record<string, number> = {}, streak: Record<string, number> = {}, consec: Record<string, number> = {}
    for (const [k, p] of [...home.lineup, ...away.lineup].entries()) { condition[p.player.id] = (k % 5) - 2; streak[p.player.id] = (k % 3) - 1 }
    for (const [k, p] of [...home.bullpen, ...away.bullpen].entries()) consec[p.id] = k % 3
    const rng = createRng(1000 + i), p = patch(i)
    if (p.boost) p.boost = { id: home.lineup[2].player.id, amount: p.boost.amount }
    const r = simulateGame({ home, away, weather: indoor, postseason: false, condition, streak, consec, ...p }, rng)
    h = fnv(fnv(h, JSON.stringify(r)), String(rng.next()))
  }
  return `${name}:${h.toString(16)}`
}

const GOLDEN = ["basic:c88d3b86", "postseason:332ba1f2", "sevenInnings:451c22cf", "exhibition:b6f7af12", "rainStop:b580115c", "resume:73792cdf", "boost:554038ab", "env:5b598d70", "hurt:16039a35"]

test('simulateGame 결과 지키기(리팩토링 안전장치)', () => {
  const got = Object.entries(scenarios).map(([n, f]) => run(n, f))
  expect(got).toEqual(GOLDEN)
})
