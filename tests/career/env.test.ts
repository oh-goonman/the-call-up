import { LEVEL_ENV, SEASON, envFor, seasonEnv } from '../../src/career/env'
import { PARK_ENV } from '../../src/data/parks'
import { TEAMS } from '../../src/data/teams'
import { GAMES_PER_LEVEL } from '../../src/career/rules'
import { buildSchedule } from '../../src/career/schedule'
import { createRng } from '../../src/sim/rng'

test('시즌 환경(규칙 사건 이전 해)은 같은 시드·해에 같고, 폭 안에서 해마다 달라진다', () => {
  expect(seasonEnv(7, 2030)).toEqual(seasonEnv(7, 2030))
  const hr = Array.from({ length: 200 }, (_, i) => seasonEnv(i + 1, 2020 + (i % 8)).hr)
  const lim = SEASON.hr * SEASON.max
  expect(Math.max(...hr)).toBeLessThanOrEqual(1 + lim + 1e-9)
  expect(Math.min(...hr)).toBeGreaterThanOrEqual(1 - lim - 1e-9)
  expect(new Set(hr.map(x => x.toFixed(4))).size).toBeGreaterThan(100)
  expect(hr.filter(x => x > 1).length).toBeGreaterThan(60) // 타고투저와 투고타저가 모두 나온다
  expect(hr.filter(x => x < 1).length).toBeGreaterThan(60)
})
test('시즌 환경은 전년 흐름을 이어받는다: 이웃한 해가 서로 가깝다', () => {
  let near = 0, far = 0
  for (let s = 1; s <= 200; s++) { near += Math.abs(seasonEnv(s, 2031).hr - seasonEnv(s, 2030).hr); far += Math.abs(seasonEnv(s, 2031).hr - seasonEnv(s + 500, 2030).hr) }
  expect(near).toBeLessThan(far * 0.9)
})
test('구장 환경: 30개 구단 모두 있고 평균이 1이다', () => {
  expect(Object.keys(PARK_ENV).sort()).toEqual(TEAMS.map(t => t.id).sort())
  for (const key of ['hr', 'hit', 'xbh'] as const) {
    const mean = TEAMS.reduce((s, t) => s + (PARK_ENV[t.id][key] ?? 1), 0) / TEAMS.length
    expect(mean).toBeCloseTo(1, 1)
  }
})
test('구장 효과는 환경 배수로 곱하지 않는다(물리 엔진이 구장 윤곽으로 계산)', () => {
  expect(envFor(1, 2027, 'MLB', 'COL')).toEqual(envFor(1, 2027, 'MLB', 'SEA'))
  expect(envFor(1, 2027, 'AA', 'COL')).toEqual(envFor(1, 2027, 'AA', 'SEA'))
})
test('마이너로 갈수록 홈런이 줄고 도루가 늘어난다', () => {
  expect(LEVEL_ENV.A.hr).toBeLessThan(LEVEL_ENV.MLB.hr)
  expect(LEVEL_ENV.ROK.sb).toBeGreaterThan(LEVEL_ENV.A.sb)
  expect(LEVEL_ENV.A.sb).toBeGreaterThan(LEVEL_ENV.AAA.sb)
  expect(LEVEL_ENV.AAA.hit).toBeGreaterThan(LEVEL_ENV.AA.hit) // 트리플A는 타자에게 유리하다
})
test('하이A와 싱글A는 132경기, 모든 레벨이 일정 안에 들어간다', () => {
  expect(GAMES_PER_LEVEL['A+']).toBe(132); expect(GAMES_PER_LEVEL.A).toBe(132)
  const days = buildSchedule(createRng(5), 2, 2027)
  for (const lv of ['AAA', 'AA', 'A+', 'A', 'ROK'] as const) {
    const perTeam = days.reduce((n, d) => n + d.games.filter(g => g.level === lv && g.home === 'NYY').length + d.games.filter(g => g.level === lv && g.away === 'NYY').length, 0)
    expect(perTeam).toBe(GAMES_PER_LEVEL[lv])
  }
})
