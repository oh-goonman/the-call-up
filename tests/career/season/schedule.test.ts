import { createRng } from '../../../src/sim/rng'
import { TEAMS } from '../../../src/data/teams'
import { GAMES_PER_LEVEL, ROK_FIRST_SERIES, SERIES_LEN, isTravelAfter } from '../../../src/career/rules'
import { buildSchedule, dateOfDay, findMakeupDay, weatherFor, type ScheduledGame } from '../../../src/career/schedule'

const sched = buildSchedule(createRng(1))

test('레벨별 경기 수와 하루 한 경기', () => {
  const cal2 = buildSchedule(createRng(1), 2, 2027) // 옛 달력은 경기 수를 3으로 나눠 130경기를 못 맞춘다
  for (const [level, n] of Object.entries(GAMES_PER_LEVEL)) for (const t of TEAMS) {
    const days = cal2.map(d => d.games.filter(g => g.level === level && (g.home === t.id || g.away === t.id)).length)
    expect(days.reduce((a, b) => a + b, 0)).toBe(n); expect(Math.max(...days)).toBeLessThanOrEqual(1)
  }
})
test('올스타 날은 7월이고 경기가 없다', () => {
  const d = sched.filter(x => x.kind === 'allstar')
  expect(d).toHaveLength(1); expect(d[0].month).toBe(7); expect(d[0].games).toEqual([])
})
test('시즌 길이 180~195일, 마지막 달 9월', () => {
  expect(sched.length).toBeGreaterThanOrEqual(180); expect(sched.length).toBeLessThanOrEqual(195)
  expect(sched.at(-1)!.month).toBe(9)
  expect(sched.at(-1)!.kind).toBe('game')
})
test('날짜: 개막은 3월 27일, 하루씩 센다, 시즌을 넘어도 센다', () => {
  expect(dateOfDay(0)).toEqual({ month: 3, dom: 27 })
  expect(dateOfDay(4)).toEqual({ month: 3, dom: 31 })
  expect(dateOfDay(5)).toEqual({ month: 4, dom: 1 })
  expect(dateOfDay(sched.length + 30).month).toBeGreaterThanOrEqual(10)
  sched.forEach((d, i) => expect({ month: d.month, dom: d.dom }).toEqual(dateOfDay(i)))
})
test('이동일: 시리즈 3일 뒤 이동일 규칙(올스타 앞뒤 제외)', () => {
  expect([0, 1, 2, 3, 4, 5].map(isTravelAfter)).toEqual([false, true, false, true, false, false])
  expect(sched.filter(d => d.kind === 'off').length).toBeGreaterThan(15)
})
test('ROK는 시리즈 18번 이후에만 뛴다', () => {
  const firstRok = sched.findIndex(d => d.games.some(g => g.level === 'ROK'))
  const firstMlb = sched.findIndex(d => d.games.some(g => g.level === 'MLB'))
  expect(firstMlb).toBe(0)
  expect(firstRok).toBeGreaterThanOrEqual(ROK_FIRST_SERIES * SERIES_LEN)
})
test('시리즈 3일은 같은 쌍·같은 홈', () => {
  const key = (d: typeof sched[number]) => d.games.filter(g => g.level === 'MLB').map(g => `${g.home}-${g.away}`).sort().join()
  expect(key(sched[0])).toBe(key(sched[1])); expect(key(sched[1])).toBe(key(sched[2]))
})
test('날씨는 같은 입력이면 같다, 지붕 구장은 비 없음, 개방 구장 비율 약 6%', () => {
  const g: ScheduledGame = { level: 'MLB', home: 'BOS', away: 'NYY' }
  expect(weatherFor(7, 2027, 10, g, false)).toEqual(weatherFor(7, 2027, 10, g, false))
  for (let d = 0; d < 300; d++) expect(weatherFor(1, 1, d, { level: 'MLB', home: 'TB', away: 'NYY' }, false).rain).toBe(false)
  let rain = 0
  const N = 4000
  for (let d = 0; d < N; d++) if (weatherFor(3, 2027, d, g, false).rain) rain++
  expect(rain / N).toBeGreaterThan(0.04); expect(rain / N).toBeLessThan(0.08)
  for (let d = 0; d < 500; d++) expect(weatherFor(3, 2027, d, g, true).rain).toBe(false)
})
test('재편성: 같은 시리즈 다음 날은 더블헤더, 시리즈 마지막 날은 다음 off 날, 없으면 null', () => {
  const g0 = sched[0].games.find(x => x.level === 'MLB')!
  expect(findMakeupDay(sched, 0, g0)).toBe(1)
  const last = sched[2].games.find(x => x.level === 'MLB')!
  const m = findMakeupDay(sched, 2, last)
  expect(m).not.toBeNull()
  expect(sched[m!].kind === 'off' || sched[m!].games.some(x => x.level === 'MLB' && new Set([x.home, x.away]).has(last.home) && new Set([x.home, x.away]).has(last.away))).toBe(true)
  const end = sched.length - 1
  expect(findMakeupDay(sched, end, sched[end].games[0])).toBeNull()
})
