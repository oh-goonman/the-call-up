import { expect, test } from 'vitest'
import { playDay } from '../../src/career/day'
import { buildSchedule, dateOfDay, findMakeupDay, stopInning, weatherFor, type ScheduledGame } from '../../src/career/schedule'
import { GAMES_PER_LEVEL } from '../../src/career/rules'
import { clubKey, type World } from '../../src/career/world'
import { buildSide } from '../../src/career/lineup'
import { TEAMS, type Level } from '../../src/data/teams'
import { fromJson, toJson } from '../../src/save'
import { simulateGame, type GameInput } from '../../src/sim/game'
import { INDOOR } from '../../src/sim/weather'
import { createRng } from '../../src/sim/rng'
import { newWorld } from './fixtures'

const sched = buildSchedule(createRng(1), 2, 2027)
const weekday = (i: number) => new Date(Date.UTC(2027, 2, 27 + i)).getUTCDay()
const g0: ScheduledGame = { level: 'MLB', home: 'BOS', away: 'NYY' }
const has = (g: ScheduledGame, t: string) => g.home === t || g.away === t

test('우천 순연: 새 달력은 약 1.5%, 옛 저장은 그대로 약 6%, 경기 중 비는 약 1%', () => {
  const N = 6000
  const rate = (calendar?: 2) => Array.from({ length: N }, (_, d) => weatherFor(3, 2027, d, g0, false, calendar).rain).filter(Boolean).length / N
  expect(rate(2)).toBeGreaterThan(0.008); expect(rate(2)).toBeLessThan(0.023)
  expect(rate()).toBeGreaterThan(0.045)
  const stops = Array.from({ length: N }, (_, d) => stopInning(3, 2027, d, g0)).filter(x => x !== null) as number[]
  expect(stops.length / N).toBeGreaterThan(0.004); expect(stops.length / N).toBeLessThan(0.018)
  expect(Math.min(...stops)).toBeGreaterThanOrEqual(1); expect(Math.max(...stops)).toBeLessThanOrEqual(8)
  expect(stopInning(3, 2027, 1, { level: 'MLB', home: 'TB', away: 'NYY' })).toBeNull()
})

test('새 일정: 마이너는 화~일 6연전, 월요일 휴식, 경기 수는 그대로', () => {
  for (const [level, n] of Object.entries(GAMES_PER_LEVEL)) for (const t of TEAMS) {
    const games = sched.map(d => d.games.filter(g => g.level === level && has(g, t.id)).length)
    expect(games.reduce((a, b) => a + b, 0), `${level} ${t.id}`).toBe(n)
    expect(Math.max(...games)).toBe(1)
  }
  const minor = (i: number, level: Level) => sched[i].games.filter(g => g.level === level).map(g => `${g.home}-${g.away}`).sort().join()
  for (let i = 0; i < sched.length; i++) {
    if (weekday(i) === 1) expect(sched[i].games.filter(g => g.level !== 'MLB'), `월요일 ${i}`).toEqual([])
    // 수~일은 전날과 같은 상대
    if (i > 0 && ![1, 2].includes(weekday(i)) && minor(i, 'AAA') && minor(i - 1, 'AAA')) expect(minor(i, 'AAA')).toBe(minor(i - 1, 'AAA'))
  }
  expect(sched.filter(d => d.kind === 'allstar').every(d => d.games.length === 0)).toBe(true)
  expect(buildSchedule(createRng(1))).not.toEqual(sched)
})

test('새 일정의 마이너 순연은 같은 상대를 다시 만나는 날에만 잡힌다', () => {
  const g = sched[3].games.find(x => x.level === 'AAA')!
  const to = findMakeupDay(sched, 3, g, 2)!
  expect(sched[to].games.some(x => x.level === 'AAA' && has(x, g.home) && has(x, g.away))).toBe(true)
  expect(findMakeupDay(sched, sched.length - 1, g, 2)).toBeNull()
})

test('저장을 불러와도 새 일정이 같다', () => {
  const w = newWorld(1)
  expect(w.calendar).toBe(3)
  const r = fromJson(toJson(w))
  expect(r.ok && r.world.schedule).toEqual(w.schedule)
})

const input = (w: World, more: Partial<GameInput> = {}): GameInput =>
  ({ home: buildSide(w, 'LAD', 'MLB', 0), away: buildSide(w, 'SF', 'MLB', 0), weather: INDOOR, postseason: false, ...more })
const sum = (r: ReturnType<typeof simulateGame>, k: 'w' | 'l' | 'cg') => Object.values(r.pitching).reduce((a, p) => a + p[k], 0)

test('7이닝 경기', () => {
  const w = newWorld(1)
  const innings = Array.from({ length: 40 }, (_, i) => simulateGame(input(w, { innings: 7 }), createRng(i)).innings)
  expect(Math.min(...innings)).toBe(7)
  expect(innings.filter(x => x === 7).length).toBeGreaterThan(30)
})

test('경기 중 비: 5회 뒤 앞선 팀이 있으면 콜드, 아니면 일시정지하고 이어서 치른다', () => {
  const w = newWorld(1)
  for (let i = 0; i < 40; i++) {
    const early = simulateGame(input(w, { stopAfter: 2 }), createRng(i))
    expect(early.halted).toBe('suspended')
    expect([early.innings, sum(early, 'w'), sum(early, 'l')]).toEqual([2, 0, 0])
    const late = simulateGame(input(w, { stopAfter: 6 }), createRng(i))
    if (late.homeRuns !== late.awayRuns) expect([late.halted, late.innings, sum(late, 'w'), sum(late, 'l')]).toEqual(['called', 6, 1, 1])
    else expect(late.halted).toBe('suspended')
    const rest = simulateGame(input(w, { resume: { inning: early.innings, home: early.homeRuns, away: early.awayRuns, winner: early.winnerId, loser: early.loserId } }), createRng(i + 100))
    expect(rest.innings).toBeGreaterThanOrEqual(9)
    expect(rest.homeRuns).toBeGreaterThanOrEqual(early.homeRuns); expect(rest.awayRuns).toBeGreaterThanOrEqual(early.awayRuns)
    // 앞서 정해진 승패투수가 이번에 안 나왔으면 줄 없이 id만 온다
    expect([rest.winnerId, rest.loserId, sum(rest, 'cg')]).toEqual([expect.any(String), expect.any(String), 0])
    for (const p of Object.values(rest.pitching)) expect(p.pitches).toBeGreaterThan(0)
  }
})

/** 첫날에 내 팀의 순연 경기를 하나 더 얹어 더블헤더를 만든다 */
function doubleHeader(level: Level) {
  for (let seed = 1; seed < 100; seed++) {
    const w = newWorld(seed); w.me.level = level
    const g = w.schedule[0].games.find(x => x.level === level && has(x, w.me.teamId))
    if (!g || weatherFor(w.seed, w.year, 0, g, false, w.calendar).rain || stopInning(w.seed, w.year, 0, g) !== null) continue
    w.makeups[0] = [{ ...g }]
    return { w, g }
  }
  throw new Error('없음')
}

test('마이너 더블헤더는 두 경기 모두 7이닝, 메이저는 9이닝', () => {
  const minor = playDay(doubleHeader('AAA').w)
  for (const r of [minor.myGame!, minor.myGame2!]) expect([r.scheduled, r.innings >= 7]).toEqual([7, true])
  const major = playDay(doubleHeader('MLB').w)
  for (const r of [major.myGame!, major.myGame2!]) expect([r.scheduled, r.innings >= 9]).toEqual([9, true])
})

test('메이저 더블헤더 날에는 40인 명단에서 한 명을 올렸다가 돌려보내고, 치른 순연 경기를 남긴다', () => {
  const { w, g } = doubleHeader('MLB')
  const key = clubKey(g.home, 'MLB'), aaa = clubKey(g.home, 'AAA')
  const before = [w.clubs[key].length, w.clubs[aaa].length]
  const extra = w.forty[g.home].filter(id => w.clubs[aaa].includes(id))
  const days = extra.map(id => w.status[id].mlbDays)
  playDay(w)
  expect([w.clubs[key].length, w.clubs[aaa].length]).toEqual(before)
  expect(extra.filter((id, i) => w.status[id].mlbDays > days[i])).toHaveLength(1) // 올라간 하루는 서비스 타임에 든다
  expect(w.madeUp?.[0]).toHaveLength(1)
})

test('일시정지된 경기는 순위에 넣지 않고 다시 치를 날에 이어진다', () => {
  for (let seed = 1; seed < 400; seed++) {
    const w = newWorld(seed)
    const stopped = w.schedule[0].games.find(g => { const s = stopInning(w.seed, w.year, 0, g); return s !== null && s < 5 && !weatherFor(w.seed, w.year, 0, g, false, w.calendar).rain })
    if (!stopped) continue
    playDay(w)
    const key = clubKey(stopped.home, stopped.level)
    expect(w.standings[key].w + w.standings[key].l).toBe(0)
    const [day, later] = Object.entries(w.makeups).flatMap(([d, gs]) => gs.filter(x => x.resume && x.home === stopped.home && x.level === stopped.level).map(x => [Number(d), x] as const))[0]
    expect(later.from).toBe(0)
    expect(dateOfDay(day).month).toBeGreaterThanOrEqual(3)
    w.dayIndex = day
    playDay(w)
    expect(w.standings[key].w + w.standings[key].l).toBeGreaterThanOrEqual(1)
    return
  }
  throw new Error('일시정지 경기를 찾지 못했다')
})

test('달력 표시가 없는 옛 저장은 올해 시즌을 옛 일정 그대로 이어 간다', () => {
  const w = newWorld(1)
  delete w.calendar
  const r = fromJson(toJson(w))
  expect(r.ok && r.world.calendar).toBeUndefined()
  expect(r.ok && r.world.schedule).toEqual(buildSchedule(createRng(w.scheduleSeed)))
})
