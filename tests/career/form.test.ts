import { stepDay } from '../../src/career/career'
import { playDay, type DayReport } from '../../src/career/day'
import { ruleDecisions } from '../../src/career/decisions'
import { absDay, baselineAvg, benchStreak, clubLog, fireP, hitWindow, persona, recordGame, roll, startedRecently, startsWindow, stintLog, trustHigh } from '../../src/career/form'
import { clubKey, emptyBat, emptyPitch, emptyStat, type GameEntry, type World } from '../../src/career/world'
import { npcOf } from '../../src/npc/state'
import { newWorld, pitcherInput, strongMe } from './fixtures'

const rest = { kind: 'rest' } as const
const entry = (w: World, patch: Partial<GameEntry> = {}): GameEntry => ({
  y: w.year, d: 0, club: clubKey(w.me.teamId, w.me.level), played: true, started: true, slot: 1, role: null, bat: null, pitch: null, ...patch,
})
const bat = (ab: number, h: number, more = {}) => ({ ...emptyBat(), pa: ab, ab, h, ...more })
const pit = (outs: number, r: number) => ({ ...emptyPitch(), outs, r, bb: 1, hr: 1 })

test('경기를 하면 log에 선발 여부와 타순이 남는다', async () => {
  const w = strongMe(newWorld(1))
  for (let i = 0; i < 10; i++) await stepDay(w, rest, ruleDecisions)
  const log = w.me.log!
  expect(log.length).toBeGreaterThan(3)
  for (const e of log) {
    expect(e).toMatchObject({ y: w.year, club: clubKey(w.me.teamId, w.me.level), role: null })
    expect(e.started).toBe(e.slot !== null)
    if (e.started) { expect(e.slot).toBeGreaterThanOrEqual(1); expect(e.slot).toBeLessThanOrEqual(9); expect(e.played).toBe(true); expect(e.bat).not.toBeNull() }
  }
  expect(log.some(e => e.started)).toBe(true)
})
test('투수는 선발이면 SP, 구원 등판이면 RP, 등판하지 않으면 null', async () => {
  const w = newWorld(2, pitcherInput)
  for (let i = 0; i < 60; i++) await stepDay(w, rest, ruleDecisions)
  const log = w.me.log!
  for (const e of log) {
    expect(e.slot).toBeNull()
    expect(e.role).toBe(e.started ? 'SP' : e.played ? 'RP' : null)
  }
  expect(log.some(e => e.role !== null)).toBe(true)
})
test('하루에 두 경기를 하면 둘 다 남는다', () => {
  const w = newWorld(1)
  const g = w.schedule[w.dayIndex].games.find(x => x.level === w.me.level && (x.home === w.me.teamId || x.away === w.me.teamId))!
  w.makeups[w.dayIndex] = [g]
  const report = playDay(w)
  recordGame(w, report)
  expect(w.me.log).toHaveLength(2)
})
test('부상이나 IL로 빠진 경기는 결장으로만 남고 기용 판단에서 빠진다(부상 마지막 날 포함)', () => {
  const spec = { name: '염좌', severity: 'minor' as const, minDays: 1, maxDays: 5 }
  for (const out of [
    { injury: { name: spec.name, daysLeft: 3, spec }, il: null },
    { injury: { name: spec.name, daysLeft: 1, spec }, il: null },
    { injury: null, il: { sinceDay: 0, minDays: 15, long: false } },
  ]) {
    const w = newWorld(1), st = w.status[w.me.playerId]
    Object.assign(st, structuredClone(out))
    const report = playDay(w)
    expect(report.myGame).toMatchObject({ postponed: false, played: false })
    recordGame(w, report)
    expect(w.me.log).toMatchObject([{ out: true, played: false }])
    expect([clubLog(w), stintLog(w)]).toEqual([[], []])
  }
})
test('뛴 경기는 그 경기에서 다쳤거나 부상 중이었어도 남는다', () => {
  const w = newWorld(1)
  const report = playDay(w)
  Object.assign(report.myGame!, { played: true, unavailable: true })
  recordGame(w, report)
  expect(w.me.log).toHaveLength(1)
})
test('우천 취소 날은 남지 않는다', () => {
  const w = newWorld(1)
  const report = { dayIndex: 0, myGame: { level: w.me.level, postponed: true, played: false } } as DayReport
  recordGame(w, report)
  recordGame(w, { dayIndex: 0, myGame: null } as DayReport)
  expect(w.me.log ?? []).toEqual([])
})
test('log는 한 시즌치(200개)로 잘리고 지난 해 것은 버린다', () => {
  const w = newWorld(1)
  const report = playDay(w)
  w.me.log = [entry(w, { y: w.year - 1 }), ...Array.from({ length: 200 }, (_, i) => entry(w, { d: i }))]
  recordGame(w, report)
  expect(w.me.log).toHaveLength(200)
  expect(w.me.log.every(e => e.y === w.year)).toBe(true)
  expect(w.me.log.at(-1)!.d).toBe(report.dayIndex)
  expect(w.me.log[0].d).toBe(1)
})
test('hitWindow: 타수 없는 경기는 건너뛰고 지금 클럽의 최근 N경기를 센다', () => {
  const w = newWorld(1)
  w.me.log = [
    entry(w, { bat: bat(4, 4) }),
    entry(w, { bat: bat(4, 1, { pa: 5, k: 2, d: 1 }) }),
    entry(w, { bat: bat(0, 0, { pa: 1 }) }),
    entry(w, { started: false, played: false }),
    entry(w, { bat: bat(3, 2, { t: 1, hr: 1 }) }),
    entry(w, { club: 'other:MLB', bat: bat(5, 5) }),
    entry(w, { y: w.year - 1, bat: bat(5, 5) }),
  ]
  expect(hitWindow(w, 2)).toEqual({ ab: 7, h: 3, pa: 8, k: 2, xbh: 3, n: 2 })
  expect(hitWindow(w, 30).n).toBe(3)
})
test('startsWindow: 보직 SP인 경기만 센다', () => {
  const w = newWorld(1, pitcherInput)
  w.me.log = [
    entry(w, { role: 'SP', pitch: pit(21, 0) }),
    entry(w, { role: 'SP', pitch: pit(18, 2) }),
    entry(w, { role: 'RP', pitch: pit(3, 9) }),
    entry(w, { role: null, started: false, played: false }),
    entry(w, { role: 'SP', pitch: pit(9, 5) }),
  ]
  expect(startsWindow(w, 2)).toEqual({ n: 2, outs: 27, r: 7, er: 7, bb: 2, hr: 2, recent: [{ outs: 18, r: 2 }, { outs: 9, r: 5 }] })
  expect(startsWindow(w, 8).n).toBe(3)
})
test('benchStreak, startedRecently 경계값', () => {
  const w = newWorld(1)
  expect(benchStreak(w)).toBe(0); expect(startedRecently(w, 5)).toBe(0)
  const log = (s: string) => { w.me.log = [...s].map(c => entry(w, { started: c === 'o' })) }
  log('o'); expect(benchStreak(w)).toBe(0); expect(startedRecently(w, 5)).toBe(0)
  log('xxx'); expect(benchStreak(w)).toBe(3)
  log('oxx'); expect(benchStreak(w)).toBe(2)
  log('xxxo'); expect(benchStreak(w)).toBe(0); expect(startedRecently(w, 5)).toBe(0)
  log('oooooox'); expect(startedRecently(w, 5)).toBe(5); expect(startedRecently(w, 2)).toBe(2) // 오늘(마지막)은 뺀다
  log('ooxxxxo'); expect(startedRecently(w, 5)).toBe(1)
})
test('baselineAvg: 올 시즌 이전 기록 타율, 타수 100 미만이면 .250', () => {
  const w = newWorld(1)
  expect(baselineAvg(w)).toBe(0.25)
  const season = (year: number, ab: number, h: number) => ({ year, teamId: w.me.teamId, level: w.me.level, stat: { ...emptyStat(), bat: bat(ab, h) } })
  w.me.seasons = [season(w.year - 1, 99, 50)]
  expect(baselineAvg(w)).toBe(0.25)
  w.me.seasons = [season(w.year - 2, 60, 18), season(w.year - 1, 40, 12), season(w.year, 500, 0)]
  expect(baselineAvg(w)).toBe(0.3)
})
test('roll은 같은 입력에서 같고 world.rngState를 바꾸지 않는다', () => {
  const w = newWorld(1), state = w.rngState
  const a = roll(w, 'interview', 3)
  expect(roll(w, 'interview', 3)).toBe(a)
  expect(a).toBeGreaterThanOrEqual(0); expect(a).toBeLessThan(1)
  expect(Math.abs(roll(w, 'a2', 3) - roll(w, 'a1', 3))).toBeGreaterThan(0.01)
  expect(roll(w, 'interview', 4)).not.toBe(a)
  expect(w.rngState).toBe(state)
  expect(absDay(w)).toBe(w.year * 1000 + w.dayIndex); expect(absDay(w, 7)).toBe(w.year * 1000 + 7)
})
test('persona는 팀이 다르면 달라질 수 있고 같은 입력에서 같다', () => {
  const w = newWorld(1), state = w.rngState
  const a = persona(w, 'manager')
  expect(persona(w, 'manager', w.me.teamId)).toEqual(a)
  expect(persona(w, 'manager', w.me.teamId === 'SF' ? 'LAD' : 'SF')).not.toEqual(a)
  for (const v of [a.patience, a.firm]) { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThan(1) }
  expect(w.rngState).toBe(state)
})
test('trustHigh는 고집에 따라 40~60에서 갈리고 fireP는 0.4~0.9', () => {
  const w = newWorld(1)
  const line = 50 + (persona(w, 'coach').firm - 0.5) * 20
  npcOf(w, 'coach').trust = line; expect(trustHigh(w, 'coach')).toBe(true)
  npcOf(w, 'coach').trust = line - 0.01; expect(trustHigh(w, 'coach')).toBe(false)
  expect([fireP(-1), fireP(0), fireP(0.5), fireP(1), fireP(9)]).toEqual([0.4, 0.4, 0.65, 0.9, 0.9])
})
