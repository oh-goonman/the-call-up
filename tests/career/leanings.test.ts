import { LOYALTY_BONUS, leaningsFrom, payScore, rivalScore, RESIGN_BONUS, type Factors, type Us } from '../../src/career/leanings'

const N = 4000
const us = (i: number): Us => { const g = (k: number) => ((i * 0.6180339887 * k) % 1 + 1) % 1; return { loyalty: g(1), pay: g(2.7), rival: g(5.3), tenure: g(7.1) } }
const share = (f: Factors, pick: (l: ReturnType<typeof leaningsFrom>) => string, v: string): number => {
  let c = 0; for (let i = 1; i <= N; i++) if (pick(leaningsFrom(us(i), f)) === v) c++
  return c / N
}
const mid: Factors = { age: 30, ovr: 53 }

test('성향: 같은 요인이면 같은 결과고, 기준점에서는 기준 비율에 가깝다', () => {
  expect(leaningsFrom(us(7), mid)).toEqual(leaningsFrom(us(7), mid))
  const near = (a: number, b: number) => expect(Math.abs(a - b)).toBeLessThan(0.03)
  near(share(mid, l => l.loyalty, 'loyal'), 0.25); near(share(mid, l => l.loyalty, 'stay'), 0.35)
  near(share(mid, l => l.rival, 'title'), 0.3); near(share(mid, l => l.rival, 'playing'), 0.3)
})
test('성향: 나이가 들수록 안정형이 늘고 금전형이 준다', () => {
  const at = (age: number) => ({ ...mid, age })
  expect(share(at(36), l => l.pay, 'security')).toBeGreaterThan(share(at(24), l => l.pay, 'security') + 0.1)
  expect(share(at(24), l => l.pay, 'money')).toBeGreaterThan(share(at(36), l => l.pay, 'money') + 0.05)
})
test('성향: 실력이 높을수록 우승형이, 낮을수록 출전형이 늘고 고참은 우승형이 늘어난다', () => {
  const at = (ovr: number, age = 28) => ({ ...mid, ovr, age })
  expect(share(at(68), l => l.rival, 'title')).toBeGreaterThan(share(at(38), l => l.rival, 'title') + 0.1)
  expect(share(at(38), l => l.rival, 'playing')).toBeGreaterThan(share(at(68), l => l.rival, 'playing') + 0.1)
  expect(share(at(53, 36), l => l.rival, 'title')).toBeGreaterThan(share(at(53, 30), l => l.rival, 'title'))
})
test('성향: 충성형 > 잔류 선호형 > 중립형 순으로 기존 구단을 더 쳐 준다', () => {
  expect(LOYALTY_BONUS.loyal).toBeGreaterThan(LOYALTY_BONUS.stay); expect(LOYALTY_BONUS.stay).toBeGreaterThan(LOYALTY_BONUS.neutral)
  expect(RESIGN_BONUS.loyal).toBeGreaterThan(RESIGN_BONUS.stay); expect(RESIGN_BONUS.stay).toBeGreaterThan(RESIGN_BONUS.neutral)
  // 잔류 선호형은 조건 차이가 크면 떠난다(가산이 몸값의 12%뿐), 충성형은 35%까지 감수한다
  expect(LOYALTY_BONUS.stay).toBeLessThan(0.15); expect(LOYALTY_BONUS.loyal).toBeGreaterThan(0.3)
})
test('성향: 계약 점수는 금전형은 연봉, 안정형은 기간을 본다', () => {
  expect(payScore('money', 1.1, 1)).toBeGreaterThan(payScore('money', 1.0, 5))
  expect(payScore('security', 0.9, 5)).toBeGreaterThan(payScore('security', 1.1, 1))
  const b = (r: number, y: number) => payScore('balanced', r, y)
  expect(b(1.1, 5)).toBeGreaterThan(b(1.0, 3)); expect(b(1.0, 3)).toBeCloseTo(0)
})
test('성향: 경쟁 점수는 우승형은 강팀을, 출전형은 빈 자리(평가 차이)를 본다', () => {
  expect(rivalScore('title', 1, true, 2)).toBeGreaterThan(rivalScore('title', 0, false, 12))
  expect(rivalScore('playing', 0, false, 12)).toBeGreaterThan(rivalScore('playing', 1, true, 2))
  const m = rivalScore('mixed', 1, true, 12)
  expect(m).toBeGreaterThan(rivalScore('mixed', 0, false, 0)); expect(m).toBeLessThan(Math.max(rivalScore('title', 1, true, 12), rivalScore('playing', 1, true, 12)))
})

import { LEAN_RULES, leanEvent, leaningsOf } from '../../src/career/leanings'
import { newWorld } from './fixtures'

test('사건: 규칙표는 기존 유형이 실제로 있는 값이고 확률은 낮음·중간·높음 셋뿐이다', () => {
  const ok: Record<string, string[]> = { loyalty: ['loyal', 'stay', 'neutral'], pay: ['money', 'security', 'balanced'], rival: ['title', 'playing', 'mixed'] }
  for (const rules of Object.values(LEAN_RULES)) for (const r of rules) {
    expect(ok[r.axis]).toContain(r.from); expect(ok[r.axis]).toContain(r.to); expect(r.from).not.toBe(r.to)
    expect([0.1, 0.25, 0.5]).toContain(r.p)
  }
})
test('사건: 방출은 충성형을 확률(높음 50%)로 한 칸 옮기고, 한 해에 같은 축은 한 번만 바뀐다. 내 선수는 건드리지 않는다', () => {
  const w = newWorld(1), ids = Object.keys(w.players).filter(id => id !== w.me.playerId).slice(0, 400)
  for (const id of ids) w.status[id].lean = { loyalty: 'loyal' }
  for (const id of ids) leanEvent(w, id, 'release')
  const moved = ids.filter(id => leaningsOf(w, id).loyalty === 'stay').length / ids.length
  expect(Math.abs(moved - 0.5)).toBeLessThan(0.1)
  // 같은 해에 또 일어나도 stay→neutral로 더 내려가지 않는다
  for (const id of ids) leanEvent(w, id, 'trade')
  expect(ids.filter(id => leaningsOf(w, id).loyalty === 'neutral').length).toBe(0)
  // 해가 바뀌면 다시 바뀔 수 있다
  w.year++
  for (const id of ids) leanEvent(w, id, 'trade')
  expect(ids.filter(id => leaningsOf(w, id).loyalty === 'neutral').length).toBeGreaterThan(0)
  const me = w.me.playerId, before = JSON.stringify(w.status[me])
  for (const ev of Object.keys(LEAN_RULES) as (keyof typeof LEAN_RULES)[]) leanEvent(w, me, ev)
  expect(JSON.stringify(w.status[me])).toBe(before)
})
test('사건: 같은 월드에서 같은 사건은 같은 결과(결정적)', () => {
  const run = () => { const w = newWorld(1), ids = Object.keys(w.players).slice(0, 200); for (const id of ids) leanEvent(w, id, 'longInjury'); return ids.map(id => JSON.stringify(w.status[id].lean ?? null)).join('|') }
  expect(run()).toBe(run())
})
