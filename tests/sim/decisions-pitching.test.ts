import { expect, test } from 'vitest'
import { createRng } from '../../src/sim/rng'
import { simulateGame, type TeamGameSide } from '../../src/sim/game'
import { indoor, makeSide } from '../support/sim'

test('승·패·세이브·홀드·완투·완봉 판정은 MLB 규칙을 지킨다', () => {
  const r = createRng(5)
  const seen = { sv: 0, hld: 0, cg: 0, sho: 0, lostHld: 0 }
  for (let i = 0; i < 2000; i++) {
    const home = makeSide(r, 'LAD'), away = makeSide(r, 'SF')
    // 완투·완봉은 드물어 뒤 절반은 선발을 오래 끌고 간다
    if (i >= 1000) for (const s of [home, away]) { s.plan.starterPitchLimit = 130; s.startingPitcher.pitch!.stamina = 99; s.startingPitcher.pitch!.control = 90; s.startingPitcher.pitch!.stuff = 90 }
    const g = simulateGame({ home, away, weather: indoor, postseason: false }, r)
    const lines = (s: TeamGameSide) => [s.startingPitcher, ...s.bullpen].flatMap(p => g.pitching[p.id] ? [{ ...g.pitching[p.id], starter: p.id === s.startingPitcher.id }] : [])
    const sum = (ls: ReturnType<typeof lines>, k: 'w' | 'l' | 'sv') => ls.reduce((a, l) => a + l[k], 0)
    const [win, lose] = g.homeRuns > g.awayRuns ? [lines(home), lines(away)] : [lines(away), lines(home)]
    expect([sum(win, 'w'), sum(win, 'l'), sum(lose, 'w'), sum(lose, 'l'), sum(lose, 'sv')]).toEqual([1, 0, 0, 1, 0])
    expect(sum(win, 'sv')).toBeLessThanOrEqual(1)
    for (const l of [...win, ...lose]) {
      if (l.sv) expect([l.w, l.starter]).toEqual([0, false])
      if (l.hld) expect([l.w, l.l, l.sv, l.starter]).toEqual([0, 0, 0, false])
      if (l.w && l.starter) expect(l.outs).toBeGreaterThanOrEqual(15)
      if (l.sho) expect([l.cg, l.r]).toEqual([1, 0])
      seen.sv += l.sv; seen.hld += l.hld; seen.cg += l.cg; seen.sho += l.sho
    }
    seen.lostHld += lose.reduce((a, l) => a + l.hld, 0) // 홀드는 팀이 져도 남는다
    for (const team of [win, lose]) if (team.some(l => l.cg)) expect(team).toHaveLength(1)
  }
  for (const n of Object.values(seen)) expect(n).toBeGreaterThan(0)
})

test('남긴 주자가 동점·역전 득점을 하면 홀드를 받지 못한다(홀드와 블론 세이브·패전이 한 투수에게 겹치지 않는다)', () => {
  for (let seed = 1; seed <= 250; seed++) {
    const r = createRng(seed), home = makeSide(r, 'LAD'), away = makeSide(r, 'SF')
    const g = simulateGame({ home, away, weather: indoor, postseason: false }, r)
    for (const l of Object.values(g.pitching)) if (l.hld) { expect(l.bs ?? 0).toBe(0); expect(l.l).toBe(0) }
  }
})
