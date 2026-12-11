import { advanceWeek, stepDay } from '../../src/career/career'
import { ruleDecisions } from '../../src/career/decisions'
import { rosterProblems } from '../../src/career/roster'
import { newWorld } from './fixtures'

test('5시즌+비시즌을 선택 없이 돌려도 명단 규칙·선수 수가 유지되고 룰5 지명이 나온다', async () => {
  const w = newWorld(1), start = Object.keys(w.players).length, picks: number[] = []
  for (let year = 1; year <= 5; year++) {
    for (let d = 0; w.phase !== 'offseason' && d < 700; d++) await stepDay(w, { kind: 'rest' }, ruleDecisions, { fast: true })
    expect(w.phase).toBe('offseason')
    for (let i = 0; i < 20 && w.phase === 'offseason'; i++) {
      const week = w.offseasonWeek
      await advanceWeek(w, ruleDecisions)
      if (week === 3) picks.push(Object.values(w.status).filter(s => s.rule5).length)
    }
    expect(w.phase).toBe('season')
    expect(rosterProblems(w)).toEqual([])
    expect(Math.abs(Object.keys(w.players).length - start)).toBeLessThanOrEqual(start * 0.1)
  }
  console.log(`룰5 지명(연도별): ${picks.join(', ')}`)
  expect(picks).toHaveLength(5)
  // 30개 구단 거의 전부가 지명하지 않는지 보는 상한. 시드에 따라 23까지 나와 25로 둔다.
  for (const n of picks) expect(n).toBeLessThanOrEqual(25)
  expect(picks.reduce((a, b) => a + b, 0)).toBeGreaterThanOrEqual(1)
}, 600_000)
