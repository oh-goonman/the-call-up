import { evalBonus, headline, levelPerfBonus, moveBonus, statSheet, trustBonus } from '../../src/career/perf'
import { clubKey, emptyStat, type World } from '../../src/career/world'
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
  expect(evalBonus(w) - season).toBeLessThan(full / 2)
  w.phase = 'offseason'
  expect(evalBonus(w)).toBe(season)
})
test('인용하는 성적은 레벨별로 나누고, 시즌 중에는 최근 성적을 덧붙인다', () => {
  const w = newWorld(1, pitcherInput), id = w.me.playerId
  w.me.level = 'AA'
  const aaa = { ...emptyStat(), g: 10, gs: 10, pitch: pit(150, 40) }, aa = { ...emptyStat(), g: 10, gs: 10, pitch: pit(150, 8) }
  played(w, 'AAA', aaa); played(w, 'AA', aa)
  w.stats[id] = { ...emptyStat(), g: 20, gs: 20, pitch: pit(300, 48) }
  expect(headline(w, id)).toMatch(/^AA ERA\+ \d+, AAA ERA\+ \d+$/)
  w.me.log = Array.from({ length: 5 }, (_, d) => ({ y: w.year, d, club: clubKey(w.me.teamId, 'AA'), played: true, started: true, slot: null, role: 'SP', bat: null, pitch: pit(18, 3) })) as unknown as World['me']['log']
  expect(headline(w, id)).toMatch(/^AA ERA\+ \d+, AAA ERA\+ \d+, 최근 ERA\+ \d+$/)
  expect(headline(w, id, false)).not.toContain('최근')
  expect(statSheet(w, id).IP).toBe(50) // AI에는 지금 레벨 기록만 보낸다
})
