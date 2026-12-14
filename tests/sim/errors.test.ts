import { expect, test } from 'vitest'
import { createRng } from '../../src/sim/rng'
import { earnedRuns, errorChance, simulateGame, type GameResult } from '../../src/sim/game'
import { makeSide, indoor } from './fixtures'

const play = (mean: number, games: number): GameResult[] => {
  const rng = createRng(3)
  const home = makeSide(rng, 'h', { mean }), away = makeSide(rng, 'a', { mean })
  return Array.from({ length: games }, () => simulateGame({ home, away, weather: indoor, postseason: false }, rng))
}
const errors = (gs: GameResult[]) => gs.reduce((a, g) => a + Object.values(g.batting).reduce((x, l) => x + (l.e ?? 0), 0), 0)

test('수비가 나쁠수록 실책 확률이 높고 상·하한이 있다', () => {
  expect(errorChance(20)).toBeGreaterThan(errorChance(50))
  expect(errorChance(50)).toBeGreaterThan(errorChance(80))
  expect(errorChance(99)).toBeGreaterThanOrEqual(0.006)
  expect(errorChance(0)).toBeLessThanOrEqual(0.1)
})

test('실책은 팀당 경기에 0.3~0.8개이고, 실책 관련 실점은 비자책이다', () => {
  const games = play(50, 400)
  const perTeam = errors(games) / games.length / 2
  expect(perTeam).toBeGreaterThan(0.3)
  expect(perTeam).toBeLessThan(0.8)
  let unearned = 0
  for (const g of games) {
    const lines = Object.values(g.pitching)
    expect(lines.reduce((a, l) => a + l.r, 0)).toBe(g.homeRuns + g.awayRuns)
    for (const l of lines) {
      expect(earnedRuns(l)).toBeGreaterThanOrEqual(0)
      unearned += l.r - earnedRuns(l)
    }
  }
  expect(unearned).toBeGreaterThan(0)
})

test('연장 자동 주자의 득점은 실책이 없어도 비자책이다', () => {
  const clean = play(50, 2000).filter(g => g.innings > 9 && !errors([g]))
  expect(clean.length).toBeGreaterThan(0)
  expect(clean.flatMap(g => Object.values(g.pitching)).reduce((a, l) => a + l.r - earnedRuns(l), 0)).toBeGreaterThan(0)
})

test('수비 능력치가 낮은 팀이 실책을 더 한다', () => {
  expect(errors(play(20, 200))).toBeGreaterThan(errors(play(80, 200)))
})
