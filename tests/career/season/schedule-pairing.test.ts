import { expect, test } from 'vitest'
import { createRng } from '../../../src/sim/rng'
import { buildSchedule } from '../../../src/career/schedule'
import { TEAMS, teamById } from '../../../src/data/teams'

const kind = (a: string, b: string): 'div' | 'lg' | 'inter' => {
  const x = teamById(a), y = teamById(b)
  return x.league !== y.league ? 'inter' : x.division === y.division ? 'div' : 'lg'
}

test('달력 3: 팀마다 지구 48·리그 66·인터리그 48경기, 홈 81±3', () => {
  for (const seed of Array.from({ length: 25 }, (_, i) => i + 1)) {
    const days = buildSchedule(createRng(seed), 3, 2027)
    const stat = Object.fromEntries(TEAMS.map(t => [t.id, { div: 0, lg: 0, inter: 0, home: 0 }]))
    for (const d of days) for (const g of d.games.filter(x => x.level === 'MLB')) {
      const k = kind(g.home, g.away)
      stat[g.home][k]++; stat[g.away][k]++; stat[g.home].home++
    }
    for (const t of TEAMS) {
      const s = stat[t.id]
      expect([s.div, s.lg, s.inter]).toEqual([48, 66, 48])
      expect(Math.abs(s.home - 81)).toBeLessThanOrEqual(3)
    }
  }
})

test('달력 3: 같은 시드는 같은 일정', () => {
  expect(buildSchedule(createRng(9), 3, 2027)).toEqual(buildSchedule(createRng(9), 3, 2027))
})
