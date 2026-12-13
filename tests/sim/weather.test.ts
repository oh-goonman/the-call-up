import { createRng } from '../../src/sim/rng'
import type { Roof, Team } from '../../src/data/teams'
import { rollWeather, hrMultiplier } from '../../src/sim/weather'

const team = (roof: Roof): Team => ({ id: 'X', nameKo: 'x', league: 'AL', division: 'East', roof, climate: 'hot', tz: 0 })
test('지붕 구장은 비·바람·보정 없음', () => {
  const r = createRng(1)
  for (const roof of ['dome', 'retractable'] as const) for (let i = 0; i < 100; i++) {
    const w = rollWeather(r, team(roof), 7)
    expect(w.rain).toBe(false); expect(hrMultiplier(w)).toBe(1)
  }
})
test('개방 구장은 비가 가끔 온다', () => {
  const r = createRng(2)
  const rains = Array.from({ length: 5000 }, () => rollWeather(r, team('open'), 5).rain).filter(Boolean).length
  expect(rains / 5000).toBeGreaterThan(0.04); expect(rains / 5000).toBeLessThan(0.08)
})
test('덥고 바람이 밖으로 불면 홈런 보정이 커진다', () => {
  const base = { rain: false, indoor: false }
  expect(hrMultiplier({ ...base, tempC: 32, windOut: 1 })).toBeGreaterThan(hrMultiplier({ ...base, tempC: 10, windOut: -1 }))
})
