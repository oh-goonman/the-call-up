import { expect, test } from 'vitest'
import { draftSequence, nextDraftOrder } from '../../src/career/draft'
import { createTournament, intlResult, playIntlDay } from '../../src/career/intl/tournament'
import { fullSeason, settleQo } from '../../src/career/qo'
import { GAMES_PER_LEVEL, TEAM_BUDGET_K } from '../../src/career/rules'
import { TEAMS } from '../../src/data/teams'
import { newWorld } from './fixtures'

const payee = TEAMS.filter(t => TEAM_BUDGET_K[t.id] <= 160_000).map(t => t.id)
const payor = TEAMS.filter(t => TEAM_BUDGET_K[t.id] > 160_000).map(t => t.id)

test('하이A·싱글A는 132경기', () => {
  expect([GAMES_PER_LEVEL['A+'], GAMES_PER_LEVEL.A]).toEqual([132, 132])
  const w = newWorld(1)
  for (const level of ['A+', 'A'] as const) expect(w.schedule.flatMap(d => d.games).filter(g => g.level === level && (g.home === 'NYY' || g.away === 'NYY'))).toHaveLength(132)
})

test('퀄리파잉 오퍼는 시즌 내내 그 팀에 있던 선수만', () => {
  const w = newWorld(1), id = w.clubs['NYY:MLB'][0]
  expect([fullSeason(w, id, 'NYY'), fullSeason(w, id, 'BOS')]).toEqual([true, false])
})

test('지명권 손익은 구단 처지와 계약 규모에 따라 다르다', () => {
  const at = (from: string, to: string, totalK: number, streak: Record<string, number> = {}) => {
    const w = newWorld(1), id = w.clubs[`${from}:MLB`][0]
    w.cbtStreak = streak; w.status[id].qoFrom = from
    const before = draftSequence(w)
    settleQo(w, id, to, totalK)
    return { w, before, after: draftSequence(w) }
  }
  const [small, small2] = payee, [big, big2] = payor
  const count = (s: string[], t: string) => s.filter(x => x === t).length
  let r = at(small, big, 60_000)
  expect(r.w.extraPicks).toEqual([{ teamId: small, kind: 'comp' }])
  expect(r.w.forfeits).toEqual([[big, 2]])
  expect(count(r.after, big)).toBe(count(r.before, big) - 1)
  r = at(small, small2, 10_000)
  expect(r.w.extraPicks).toEqual([{ teamId: small, kind: 'comp', after: 2 }])
  expect(r.w.forfeits).toEqual([[small2, 3]])
  r = at(big, big2, 90_000, { [big]: 1, [big2]: 2 })
  expect(r.w.extraPicks).toEqual([{ teamId: big, kind: 'comp', after: 4 }])
  expect(r.w.forfeits).toEqual([[big2, 2], [big2, 5]])
  expect(count(r.after, big2)).toBe(count(r.before, big2) - 2)
  expect(r.after.length).toBe(r.before.length - 1) // 2장 잃고 보상 1장
})

test('추첨 제한에 걸린 팀은 10순위 앞으로 오지 않는다', () => {
  const [small] = payee, [big] = payor
  for (let seed = 1; seed <= 30; seed++) {
    const w = newWorld(1); w.seed = seed
    w.lotteryRun = { [big]: 1, [small]: 2 }
    const order = nextDraftOrder(w)
    expect(order.indexOf(big)).toBeGreaterThanOrEqual(9)
    expect(order.indexOf(small)).toBeGreaterThanOrEqual(9)
    expect(new Set(order).size).toBe(30)
  }
})

const run = (kind: 'wbc' | 'premier12', year: number, week: number) => {
  const w = newWorld(1); w.phase = 'offseason'; w.year = year; w.offseasonWeek = week
  createTournament(w, kind).stage = 'play'
  while (!playIntlDay(w).finished);
  return w.intl!
}

test('프리미어12는 16개국: 조별 리그, 2라운드, 슈퍼라운드, 결승', () => {
  const s = run('premier12', 2027, 1)
  expect(s.groups.map(g => g.length)).toEqual([4, 4, 4, 4])
  expect(s.second!.map(g => g.length)).toEqual([4, 4])
  expect(s.super).toHaveLength(4)
  expect(s.games.map(d => d.length)).toEqual([8, 8, 8, 4, 4, 4, 2, 2, 2, 1])
  expect(s.super).toContain(s.champion)
  const out = s.nations.filter(n => intlResult(s, n) === 'group')
  expect(out).toHaveLength(8)
  expect(s.nations.filter(n => intlResult(s, n) === 'quarter')).toHaveLength(4)
  expect(s.nations.filter(n => intlResult(s, n) === 'semi')).toHaveLength(2)
})

test('WBC는 콜드게임이 있다', () => {
  const games = [0, 1].flatMap(i => run('wbc', 2029 + i * 4, 17).games.slice(0, 6).flat())
  for (const g of games) expect(Math.abs(g.runs![0] - g.runs![1])).toBeLessThan(30)
})
