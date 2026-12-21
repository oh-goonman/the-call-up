import { actingStyle, contextOf, raceOf } from '../../src/career/front-context'
import { effectiveBudget, teamBudget } from '../../src/career/market'
import { FRONT_MONEY } from '../../src/career/front-money'
import { TEAMS } from '../../src/data/teams'
import { newWorld } from './fixtures'

/** 승률 순으로 줄을 세워 g경기 시점 기록을 만든다 */
function season(w: ReturnType<typeof newWorld>, g: number) {
  for (const league of ['AL', 'NL']) TEAMS.filter(t => t.league === league).forEach((t, i, all) => {
    const wins = Math.round(g * (0.62 - 0.24 * i / (all.length - 1))); Object.assign(w.standings[`${t.id}:MLB`], { w: wins, l: g - wins })
  })
}

test('시즌 초(20경기 미만)는 모두 중립이다', () => {
  const w = newWorld(1); season(w, 10)
  expect(TEAMS.every(t => raceOf(w, t.id) === 'mid')).toBe(true)
})

test('잘하는 팀은 경쟁권, 못하는 팀은 탈락권이고, 둘 다 있다', () => {
  const w = newWorld(1); season(w, 100)
  const r = TEAMS.map(t => raceOf(w, t.id))
  expect(r).toContain('contend'); expect(r).toContain('out')
  const best = TEAMS.filter(t => t.league === 'AL').reduce((a, b) => (w.standings[`${b.id}:MLB`].w > w.standings[`${a.id}:MLB`].w ? b : a))
  const worst = TEAMS.filter(t => t.league === 'AL').reduce((a, b) => (w.standings[`${b.id}:MLB`].w < w.standings[`${a.id}:MLB`].w ? b : a))
  expect(raceOf(w, best.id)).toBe('contend'); expect(raceOf(w, worst.id)).toBe('out')
})

test('경쟁권은 더 쓰고 탈락권은 아낀다', () => {
  const w = newWorld(1); season(w, 100)
  const best = TEAMS.filter(t => t.league === 'AL').reduce((a, b) => (w.standings[`${b.id}:MLB`].w > w.standings[`${a.id}:MLB`].w ? b : a)).id
  const worst = TEAMS.filter(t => t.league === 'AL').reduce((a, b) => (w.standings[`${b.id}:MLB`].w < w.standings[`${a.id}:MLB`].w ? b : a)).id
  w.fronts = { [best]: { style: 'data', since: w.year }, [worst]: { style: 'data', since: w.year } }
  expect(effectiveBudget(w, best)).toBe(Math.round(teamBudget(w, best) * FRONT_MONEY.data.spend * contextOf(w, best).spend))
  expect(contextOf(w, best).spend).toBeGreaterThan(1); expect(contextOf(w, worst).spend).toBeLessThan(1)
  expect(contextOf(w, worst).margin).toBeGreaterThan(contextOf(w, best).margin)
})

test('탈락이 굳어진 윈나우만 그 시즌 리빌딩처럼 움직인다', () => {
  const w = newWorld(1); season(w, 120)
  const worst = TEAMS.filter(t => t.league === 'AL').reduce((a, b) => (w.standings[`${b.id}:MLB`].w < w.standings[`${a.id}:MLB`].w ? b : a)).id
  w.fronts = { [worst]: { style: 'winNow', since: w.year } }; expect(actingStyle(w, worst)).toBe('rebuild')
  w.fronts[worst] = { style: 'data', since: w.year }; expect(actingStyle(w, worst)).toBe('data')
  const early = newWorld(1); season(early, 60); early.fronts = { [worst]: { style: 'winNow', since: early.year } }
  expect(actingStyle(early, worst)).toBe('winNow') // 아직은 포기하지 않는다
})
