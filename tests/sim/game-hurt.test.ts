import { simulateGame } from '../../src/sim/game'
import { createRng } from '../../src/sim/rng'
import { indoor, makeSide } from './fixtures'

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
