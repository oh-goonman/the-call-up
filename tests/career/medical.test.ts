import { playDay } from '../../src/career/day'
import { absDay } from '../../src/career/form'
import { addRisk, injuryRisk } from '../../src/career/medical'
import { rollInjury } from '../../src/career/status'
import { addBoost, applyAction, pruneEffects } from '../../src/career/training'
import { createRng } from '../../src/sim/rng'
import { newWorld } from './fixtures'

test('injuryRisk는 유효한 배수를 곱한다', () => {
  const w = newWorld(1)
  expect(injuryRisk(w)).toBe(1)
  addRisk(w, 1.5, 3); addRisk(w, 0.7, 21)
  expect(injuryRisk(w)).toBeCloseTo(1.05)
  expect(injuryRisk(w, w.dayIndex + 4)).toBeCloseTo(0.7)
  w.dayIndex += 4
  expect(injuryRisk(w)).toBeCloseTo(0.7)
})
test('rollInjury는 risk만큼 확률을 올리고 rng 소비는 같다', () => {
  const o = { pitcher: true, pitches: 100, fatigue: 100 }
  const count = (risk?: number) => { const r = createRng(3); let c = 0; for (let i = 0; i < 2000; i++) if (rollInjury(r, { ...o, risk })) c++; return c }
  expect(count(2)).toBeGreaterThan(count())
  const a = createRng(4), b = createRng(4)
  expect(rollInjury(a, o)).toBeNull(); expect(rollInjury(b, { ...o, risk: 2 })).toBeNull()
  expect(a.getState()).toBe(b.getState())
})
test('배수는 내 선수에게만', () => {
  const w = newWorld(1), me = w.me.playerId
  addRisk(w, 1000, 30)
  let before: Record<string, number> = {}, played = false
  for (let i = 0; i < 20 && !played; i++) {
    before = Object.fromEntries(Object.entries(w.stats).map(([id, s]) => [id, s.g]))
    played = !!playDay(w).myGame?.played
  }
  expect(played).toBe(true)
  expect(w.status[me].injury).not.toBeNull()
  const others = Object.keys(w.stats).filter(id => id !== me && w.stats[id].g > (before[id] ?? 0))
  expect(others.length).toBeGreaterThan(100)
  expect(others.filter(id => w.status[id].injury).length).toBeLessThan(others.length / 2)
})
test('1보다 작은 훈련 효과는 코치 보너스와 곱해진다', () => {
  for (const [bonus, exp] of [[null, 2.4], ['contact', 3.6]] as const) {
    const w = newWorld(1)
    w.me.coachBonus = bonus
    addBoost(w, { rating: 'all', mult: 0.6, until: absDay(w) })
    applyAction(w, { kind: 'batting' })
    expect(w.status[w.me.playerId].exp.contact).toBeCloseTo(exp)
  }
})
test('pruneEffects는 지난 위험을 지운다', () => {
  const w = newWorld(1)
  addRisk(w, 1.5, 3); addRisk(w, 0.7, 21)
  w.dayIndex += 4
  pruneEffects(w)
  expect(w.me.health!.risk).toEqual([{ mult: 0.7, until: absDay(w, 21) }])
  w.dayIndex += 30
  pruneEffects(w)
  expect(w.me.health!.risk).toBeUndefined()
})
