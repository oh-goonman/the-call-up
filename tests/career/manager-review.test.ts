import { expectedPcts, fireChance, FRONT_REVIEW, replaceManager, reviewManagers, reviewScore } from '../../src/career/manager-review'
import { styleWeights } from '../../src/career/front-move'
import { managerOf, type FrontStyle } from '../../src/career/staff'
import type { CareerEvent } from '../../src/career/events'
import { npcOf } from '../../src/npc/state'
import { TEAMS } from '../../src/data/teams'
import { noteInto } from '../../src/career/news'
import { newWorld } from './fixtures'

const STYLES = Object.keys(FRONT_REVIEW) as FrontStyle[]
const setRec = (w: ReturnType<typeof newWorld>, t: string, wins: number, losses: number) => Object.assign(w.standings[`${t}:MLB`], { w: wins, l: losses })

test('참을성은 평균 0, 월간 배수는 평균 1이다', () => {
  const w = styleWeights(), total = Object.values(w).reduce((a, b) => a + b, 0)
  expect(STYLES.reduce((s, st) => s + FRONT_REVIEW[st].patience * w[st], 0) / total).toBeCloseTo(0, 6)
  expect(STYLES.reduce((s, st) => s + FRONT_REVIEW[st].monthly * w[st], 0) / total).toBeCloseTo(1, 6)
})

test('기대 승률 평균은 0.5이고, 성적이 나쁠수록·참을성이 낮을수록 경질 확률이 높다', () => {
  const w = newWorld(1), e = expectedPcts(w)
  expect(Object.values(e).reduce((a, b) => a + b, 0) / TEAMS.length).toBeCloseTo(0.5, 1)
  expect(fireChance(-0.1, 0)).toBeGreaterThan(fireChance(-0.05, 0))
  expect(fireChance(-0.08, -0.015)).toBeGreaterThan(fireChance(-0.08, 0.02))
  setRec(w, 'NYY', 20, 80); expect(reviewScore(w, 'NYY', e.NYY)).toBeLessThan(-0.1)
})

test('감독을 바꾸면 옛 감독은 풀로, 새 감독은 신뢰 50으로 시작한다', () => {
  const w = newWorld(1), old = npcOf(w, 'manager', 'KC').name; managerOf(w, 'KC'); npcOf(w, 'manager', 'KC').trust = 90
  const r = replaceManager(w, 'KC')
  expect(r.fired).toBe(old); expect(w.managers!.KC.n).toBe(2); expect(npcOf(w, 'manager', 'KC')).toMatchObject({ name: r.hired, trust: 50, memory: [] })
  expect(w.managerPool!.some(m => m.name === old && m.from === 'KC')).toBe(true)
})

test('같은 상태에서는 같은 결과이고, 선임 직후에는 월간 평가를 피한다', () => {
  const make = () => { const w = newWorld(1); for (const t of TEAMS) setRec(w, t.id, 20, 80); return w }
  const run = (w: ReturnType<typeof newWorld>) => { const ev: CareerEvent[] = []; return reviewManagers(w, 'month', noteInto(w, ev), ev) }
  const a = run(make()), b = run(make())
  expect(a).toEqual(b); expect(a.length).toBeGreaterThan(0)
  const w = make(); run(w); expect(run(w)).toEqual([]) // 방금 앉힌 감독은 보호
})

test('최근 흐름이 나쁘면 점수가 낮고, 주전 부상은 점수를 너그럽게 만든다', () => {
  const w = newWorld(1), e = expectedPcts(w)
  setRec(w, 'NYY', 50, 50); const base = reviewScore(w, 'NYY', e.NYY)
  w.standings['NYY:MLB'].last = 'LLLLLLLLLL'; expect(reviewScore(w, 'NYY', e.NYY)).toBeLessThan(base)
  const cold = reviewScore(w, 'NYY', e.NYY)
  for (const id of w.clubs['NYY:MLB'].slice(0, 8)) w.status[id].injury = { name: '근육통', daysLeft: 20, total: 20 } as never
  expect(reviewScore(w, 'NYY', e.NYY)).toBeGreaterThan(cold)
})
