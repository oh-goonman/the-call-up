import { simulateGame } from '../../src/sim/game'
import { createRng } from '../../src/sim/rng'
import { indoor, makeSide } from '../support/sim'

const sides = () => ({ home: makeSide(createRng(1), 'H'), away: makeSide(createRng(2), 'A') })

test('경기 중에 다친 타자는 빠지고 벤치 선수가 들어온다', () => {
  const { home, away } = sides(), hurt = away.lineup[0].player
  const r = simulateGame({ home, away, weather: indoor, postseason: false, hurt: p => p.id === hurt.id }, createRng(3))
  expect(r.batting[hurt.id].pa).toBe(1)
  expect(away.bench.some(p => r.batting[p.id])).toBe(true)
})
test('경기 중에 다친 투수는 다음 타자 전에 내려간다', () => {
  const { home, away } = sides(), sp = home.startingPitcher.id
  const r = simulateGame({ home, away, weather: indoor, postseason: false, hurt: (p, pitching) => pitching && p.id === sp }, createRng(3))
  expect(r.pitching[sp].bf).toBe(1)
  expect(home.bullpen.some(p => r.pitching[p.id])).toBe(true)
})
test('바꿀 선수가 없으면 묻지 않는다', () => {
  const home = makeSide(createRng(1), 'H', { bench: 0, bullpen: 0 }), away = makeSide(createRng(2), 'A', { bench: 0, bullpen: 0 })
  let asked = 0
  simulateGame({ home, away, weather: indoor, postseason: false, hurt: () => { asked++; return true } }, createRng(3))
  expect(asked).toBe(0)
})

test('올스타 방식: 선발 2이닝, 구원 1이닝씩 던지고 벤치 타자가 모두 나온다', () => {
  const opts = { bullpen: 8, bench: 3 }
  const home = makeSide(createRng(1), 'H', opts), away = makeSide(createRng(2), 'A', opts)
  const r = simulateGame({ home, away, weather: indoor, postseason: false, exhibition: true }, createRng(3))
  for (const s of [home, away]) {
    expect(r.pitching[s.startingPitcher.id].outs).toBeLessThanOrEqual(6)
    for (const p of s.bullpen) if (r.pitching[p.id] && r.innings === 9) expect(r.pitching[p.id].outs).toBeLessThanOrEqual(3)
    for (const p of s.bench) expect(r.batting[p.id]).toBeDefined()
  }
})
