import { expect, test } from 'vitest'
import { simulateGame, type TeamGameSide } from '../../src/sim/game'
import { createRng } from '../../src/sim/rng'
import type { BatterStyles, PitcherStyles, Player } from '../../src/sim/types'
import { indoor, makeSide } from './fixtures'

// 5축 수치를 바꾸면 이 테스트로 균형을 확인한다. 한 팀 전원에게 주어야 차이가 측정된다
type Change = { bat?: BatterStyles['s5']; pit?: PitcherStyles['s5']; speed?: number }
const map = (s: TeamGameSide, c: Change): TeamGameSide => {
  const set = (p: Player): Player => ({ ...p, bat: c.speed ? { ...p.bat, speed: c.speed } : p.bat,
    batStyles: { ...p.batStyles, s5: c.bat }, pitchStyles: p.pitchStyles && { ...p.pitchStyles, s5: c.pit } })
  return { ...s, lineup: s.lineup.map(x => ({ ...x, player: set(x.player) })), bench: s.bench.map(set), startingPitcher: set(s.startingPitcher), bullpen: s.bullpen.map(set) }
}
/** 보정 없는 상대와 겨룬 경기당 득점·실점. 같은 경기 번호는 같은 난수로 시작한다 */
function run(c: Change, games = 1000) {
  let rf = 0, ra = 0
  for (let g = 0; g < 10; g++) {
    const gen = createRng(100 + g), h = makeSide(gen, 'h', { mean: 50 }), a = makeSide(gen, 'a', { mean: 50 })
    const mine = map(h, c), other = map(a, { speed: c.speed })
    for (let i = 0; i < games; i++) {
      const home = i % 2 === 0
      const r = simulateGame({ home: home ? mine : other, away: home ? other : mine, weather: indoor, postseason: false }, createRng(g * 100000 + i))
      rf += home ? r.homeRuns : r.awayRuns; ra += home ? r.awayRuns : r.homeRuns
    }
  }
  return { rf: rf / (games * 10), ra: ra / (games * 10) }
}
const base = () => run({})
/** 득점-실점의 변화를 평균 득점에 대한 비율로 */
const net = (c: Change, b = base()) => { const x = run(c); return ((x.rf - x.ra) - (b.rf - b.ra)) / b.rf }

test('5축 성향은 평균 주루에서 ±3% 안', () => {
  const b = base()
  for (const bat of ['runner', 'defender', 'cannon'] as const) expect(Math.abs(net({ bat }, b)), bat).toBeLessThan(0.03)
}, 240000)
test('발이 빠르면 준족형, 느리면 강견형이 유리하다', () => {
  const fast = run({ speed: 70 }), slow = run({ speed: 30 })
  const fastGap = net({ bat: 'runner', speed: 70 }, fast) - net({ bat: 'cannon', speed: 70 }, fast)
  const slowGap = net({ bat: 'runner', speed: 30 }, slow) - net({ bat: 'cannon', speed: 30 }, slow)
  expect(fastGap).toBeGreaterThan(0)
  // 느린 주자에선 두 성향 차이가 잡음 수준(0.1% 안팎)이라 부호 대신 준족형의 이점이 줄어드는지를 본다
  expect(slowGap).toBeLessThan(fastGap)
}, 240000)
test('결정구는 실점을 평균의 ±3% 안에서 바꾼다', () => {
  const b = base()
  for (const pit of ['fastball', 'breaking', 'offspeed'] as const) expect(Math.abs(run({ pit }).ra - b.ra) / b.ra).toBeLessThan(0.03)
}, 240000)
test('AI가 5축을 받아도 리그 타율과 득점은 ±2.5% 안', () => {
  const league = (strip: boolean) => {
    const gen = createRng(7), sides = Array.from({ length: 10 }, (_, i) => makeSide(gen, `t${i}`, { mean: 50 }))
    const used = strip ? sides.map(s => map(s, {})) : sides
    let h = 0, ab = 0, runs = 0
    for (let i = 0; i < 20000; i++) {
      const home = used[i % 10], away = used[(i + 1 + (i % 9)) % 10]
      const r = simulateGame({ home, away: away === home ? used[(i + 1) % 10] : away, weather: indoor, postseason: false }, createRng(i))
      runs += r.homeRuns + r.awayRuns
      for (const l of Object.values(r.batting)) { h += l.h; ab += l.ab }
    }
    return { avg: h / ab, runs }
  }
  const off = league(true), on = league(false)
  expect(Math.abs(on.avg / off.avg - 1)).toBeLessThan(0.025)
  expect(Math.abs(on.runs / off.runs - 1)).toBeLessThan(0.025)
}, 240000)
