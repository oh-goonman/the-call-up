import { enterLevel, levelStats } from '../../src/career/level-stats'
import { expect, test } from 'vitest'
import { DEFAULT_BASE, fip, hitterScore, levelBaselines, metricSheet, pitcherScore, woba } from '../../src/career/metrics'
import { perfBonus, statSheet } from '../../src/career/perf'
import { recordTables } from '../../src/ui/records'
import { emptyStat } from '../../src/career/world'
import { newWorld, pitcherInput } from './fixtures'

const hitter = (patch: object) => { const s = emptyStat(); s.g = 100; Object.assign(s.bat, { pa: 400, ab: 360, h: 95, d: 20, t: 2, hr: 10, bb: 36, hbp: 4, k: 80 }, patch); return s }
const pitcher = (patch: object, g = 30, gs = 30) => { const s = emptyStat(); s.g = g; s.gs = gs; Object.assign(s.pitch, { outs: 450, h: 150, r: 70, bb: 45, k: 130, hr: 18, hbp: 4, bf: 640 }, patch); return s }

test('wOBA와 FIP는 공식대로', () => {
  expect(woba(hitter({}).bat)).toBeCloseTo((0.69 * 36 + 0.72 * 4 + 0.89 * 63 + 1.27 * 20 + 1.62 * 2 + 2.1 * 10) / 400, 4)
  expect(fip(pitcher({}).pitch, DEFAULT_BASE)).toBeCloseTo((13 * 18 + 3 * 49 - 2 * 130) / 150 + DEFAULT_BASE.fipc, 4)
})

test('타격·도루·득점권이 좋을수록 타자 점수가 높고 −4~4를 넘지 않는다', () => {
  const base = hitterScore(hitter({}).bat, DEFAULT_BASE)
  expect(hitterScore(hitter({ hr: 30 }).bat, DEFAULT_BASE)).toBeGreaterThan(base)
  expect(hitterScore(hitter({ sb: 40, cs: 5 }).bat, DEFAULT_BASE)).toBeGreaterThan(base)
  expect(hitterScore(hitter({ rab: 100, rh: 40 }).bat, DEFAULT_BASE)).toBeGreaterThan(hitterScore(hitter({ rab: 100, rh: 15 }).bat, DEFAULT_BASE))
  expect(hitterScore(hitter({ h: 200, hr: 80 }).bat, DEFAULT_BASE)).toBe(4)
})

test('투수는 실점이 같아도 삼진·볼넷·홈런이 좋으면 높고, 불펜은 물려받은 주자도 본다', () => {
  expect(pitcherScore(pitcher({ k: 200, bb: 25, hr: 8 }), DEFAULT_BASE)).toBeGreaterThan(pitcherScore(pitcher({}), DEFAULT_BASE))
  const rp = (irs: number) => pitcherScore(pitcher({ outs: 180, r: 28, h: 58, k: 60, bb: 20, hr: 7, ir: 30, irs }, 50, 0), DEFAULT_BASE)
  expect(rp(3)).toBeGreaterThan(rp(18))
})

test('새 기록이 없는 옛 저장의 성적도 숫자가 나온다', () => {
  const s = hitter({})
  for (const k of ['rab', 'rh', 'lab', 'lh', 'gb', 'ld', 'fb', 'hard', 'gidp'] as const) delete s.bat[k]
  expect(Number.isFinite(hitterScore(s.bat, DEFAULT_BASE))).toBe(true)
  for (const [, v] of metricSheet(s, false, DEFAULT_BASE)) expect(String(v)).not.toMatch(/NaN|undefined|Infinity/)
})

test('지난 시즌 점수를 30% 섞어 시즌 초에도 0이 아니다', () => {
  const w = newWorld(1), id = w.me.playerId
  expect(perfBonus(w, id)).toBe(0)
  w.prev = { [id]: 3 }
  expect(perfBonus(w, id)).toBe(3)
  w.stats[id] = hitter({})
  const now = hitterScore(w.stats[id].bat, DEFAULT_BASE)
  expect(perfBonus(w, id)).toBeCloseTo(0.7 * now + 0.3 * 3, 5)
})

test('레벨 평균은 그 레벨 선수들의 기록으로 잡는다', () => {
  const w = newWorld(1, pitcherInput)
  expect(levelBaselines(w).MLB).toEqual(DEFAULT_BASE)
  for (const id of w.clubs['LAD:AA']) w.stats[id] = w.players[id].position === 'P' ? pitcher({ r: 200, outs: 4500 }) : hitter({ pa: 4000, ab: 3600, h: 1300, hr: 200, d: 200 })
  const b = levelBaselines(w)
  expect(b.AA.woba).toBeGreaterThan(DEFAULT_BASE.woba)
  expect(b.MLB).toEqual(DEFAULT_BASE)
})

test('분석 화면의 세부 지표 표와 AI에게 보내는 성적표', () => {
  const w = newWorld(1), id = w.me.playerId
  expect(statSheet(w, id)).toEqual({})
  w.stats[id] = hitter({})
  w.me.splits = [{ year: w.year, teamId: w.me.teamId, level: w.me.level, stat: w.stats[id] }]
  const sheet = statSheet(w, id)
  expect(Object.keys(sheet)).toEqual(expect.arrayContaining(['AVG', 'OPS', 'HR', 'wOBA', 'wRC+', 'WAR']))
  const t = recordTables(w)
  expect(t.advanced.head).toContain('wRC+')
  expect(t.advanced.rows[0]).toHaveLength(3 + t.advanced.head.length)
  expect(t.advanced.head.filter(h => !t.advanced.tips[h])).toEqual([])
  const p = newWorld(1, pitcherInput)
  expect(recordTables(p).advanced.head.filter(h => !recordTables(p).advanced.tips[h])).toEqual([])
})

test('승격·강등 후 같은 레벨은 합치고 리그 평균에는 원래 기록만 남긴다', () => {
  const w = newWorld(1), id = w.clubs['LAD:AAA'][0]
  enterLevel(w, id, 'AAA')
  w.stats[id] = hitter({})
  const avg = levelBaselines(w).AAA
  enterLevel(w, id, 'MLB')
  w.stats[id].bat.pa += 10
  w.stats[id].bat.ab += 10
  expect(levelBaselines(w).AAA).toEqual(avg)
  enterLevel(w, id, 'AAA')
  w.stats[id].bat.pa += 5
  expect(levelStats(w, id).map(r => [r.level, r.stat.bat.pa])).toEqual([['AAA', 405], ['MLB', 10]])
})
