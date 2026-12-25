import { enterLevel } from '../../src/career/level-stats'
import { expectedQuality, luckGap } from '../../src/career/slump'
import { seasonFacts, futureBonus, trend, evalBonus, levelPerfBonus, moveBonus, statSheet, trustBonus } from '../../src/career/perf'
import { emptyStat, type World } from '../../src/career/world'
import type { Level } from '../../src/data/teams'
import { newWorld, pitcherInput, playedLog } from './fixtures'

const bat = (pa: number, h: number, hr = 0) => ({ ...emptyStat().bat, pa, ab: pa, h, hr })
const pit = (outs: number, r: number) => ({ ...emptyStat().pitch, outs, bf: outs + r, h: r, r })
/** 올해 level에서 line을 기록한 것으로 만든다 */
function played(w: World, level: Level, stat: ReturnType<typeof emptyStat>): void {
  (w.me.splits ??= []).push({ year: w.year, teamId: w.me.teamId, level, stat })
}
function hitter(seasonH: number, recentH: number): World {
  const w = newWorld(1), stat = { ...emptyStat(), g: 75, bat: bat(300, seasonH) }
  w.stats[w.me.playerId] = stat
  played(w, w.me.level, stat)
  playedLog(w, 25, { bat: bat(4, recentH) }) // 최근 100타석
  return w
}

test('시즌 중 평가는 시즌 75%에 최근 25%를 섞는다', () => {
  const w = hitter(60, 2), season = levelPerfBonus(w, w.me.playerId)
  const onlyRecent = hitter(150, 2) // 시즌 전체도 .500이면 시즌 점수가 곧 최근 점수
  const recent = levelPerfBonus(onlyRecent, onlyRecent.me.playerId)
  expect(evalBonus(w)).toBeCloseTo(0.75 * season + 0.25 * recent)
  expect(moveBonus(w)).toBeCloseTo(evalBonus(w) + trustBonus(w))
})
test('최근 기록이 적으면 그만큼만 섞고, 시즌 중이 아니면 시즌 전체만 본다', () => {
  const w = hitter(60, 2), season = levelPerfBonus(w, w.me.playerId), full = evalBonus(w) - season
  w.me.log = w.me.log!.slice(0, 5) // 20타석
  expect(evalBonus(w) - season).toBeCloseTo(full / 2) // 40타석 창의 절반
  w.phase = 'offseason'
  expect(evalBonus(w)).toBe(season)
})
test('AI에는 지금 레벨 기록만 보낸다', () => {
  const w = newWorld(1, pitcherInput), id = w.me.playerId
  w.me.level = 'AA'
  const aaa = { ...emptyStat(), g: 10, gs: 10, pitch: pit(150, 40) }, aa = { ...emptyStat(), g: 10, gs: 10, pitch: pit(150, 8) }
  played(w, 'AAA', aaa); played(w, 'AA', aa)
  w.stats[id] = { ...emptyStat(), g: 20, gs: 20, pitch: pit(300, 48) }
  expect(statSheet(w, id).IP).toBe(50)
})

test('다년 평가는 연도와 표본으로 가중하고 충분한 두 시즌부터 꾸준함을 반영한다', () => {
  const w = newWorld(1), id = w.me.playerId, level = w.me.level
  w.history = { [id]: [[2026, level, 100, 2], [2025, level, 200, -1], [2024, level, 100, 1]] }
  expect(trend(w, id).long).toBeCloseTo((1000 - 800 + 300) / 1600)
  w.history[id] = [[2026, level, 100, 2], [2025, level, 10, 1]]
  expect(trend(w, id).spread).toBeUndefined()
  w.history[id] = [[2026, level, 100, 2], [2025, level, 100, 2]]
  expect(trend(w, id).spread).toBe(0)
  expect(futureBonus(w, id)).toBeGreaterThan(2)
})

test('승격 직후 성적표는 직전 레벨을 분리하고 기대 성적만 평균 비율로 환산한다', () => {
  const w = newWorld(1), id = w.me.playerId
  w.me.level = 'MLB'
  enterLevel(w, id, 'AAA')
  w.stats[id] = { ...emptyStat(), g: 60, bat: bat(200, 60) }
  enterLevel(w, id, 'MLB')
  w.stats[id].g++
  w.stats[id].bat.pa += 4
  expect(statSheet(w, id).PA).toBe(4)
  expect(seasonFacts(w)?.text).toContain('AAA 60경기')
  w.lg = { MLB: { woba: 0.3, era: 4, fipc: 3 }, AAA: { woba: 0.4, era: 5, fipc: 3 } }
  w.me.xlog = Array.from({ length: 40 }, () => ({ level: 'AAA', o: 'OUT', x: [0, 0.5, 0, 0], risp: false, on: 0, rbi: 0 }))
  expect(luckGap(w)?.g).toBeCloseTo(0.33)
  expect(expectedQuality(w)?.q).toBeCloseTo(0.03)
})
