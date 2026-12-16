import { createRng } from '../../src/sim/rng'
import { conditionDelta, midpointDays, pitcherRest, rollInjury } from '../../src/career/status'

test('컨디션: 피로가 높을수록 평균이 낮고 −6~4 안', () => {
  const r = createRng(1)
  const mean = (f: number, a = 0) => { let s = 0; for (let i = 0; i < 4000; i++) { const d = conditionDelta(r, f, a); expect(d).toBeGreaterThanOrEqual(-6); expect(d).toBeLessThanOrEqual(4); s += d } return s / 4000 }
  expect(mean(0)).toBeGreaterThan(mean(80)); expect(mean(80)).toBeGreaterThan(mean(100))
  expect(mean(0)).toBeCloseTo(0, 0)
  expect(mean(0, 5)).toBeLessThan(mean(0) - 1.5)
})
test('부상 확률은 피로·투구 수에 따라 늘고 심각도 분포가 대략 60/30/10', () => {
  const r = createRng(2)
  const rate = (o: Parameters<typeof rollInjury>[1], n = 60000) => { let c = 0; for (let i = 0; i < n; i++) if (rollInjury(r, o)) c++; return c / n }
  expect(rate({ pitcher: false, pitches: 0, fatigue: 0 })).toBeCloseTo(0.002, 3)
  expect(rate({ pitcher: false, pitches: 0, fatigue: 100 })).toBeGreaterThan(rate({ pitcher: false, pitches: 0, fatigue: 0 }))
  expect(rate({ pitcher: true, pitches: 110, fatigue: 50 })).toBeGreaterThan(rate({ pitcher: true, pitches: 10, fatigue: 50 }))
  const sev = { minor: 0, moderate: 0, major: 0 }; let n = 0
  while (n < 3000) { const s = rollInjury(r, { pitcher: true, pitches: 100, fatigue: 100 }); if (s) { sev[s.severity]++; n++; expect(s.minDays).toBeLessThanOrEqual(s.maxDays) } }
  expect(sev.minor / n).toBeCloseTo(0.6, 1); expect(sev.moderate / n).toBeCloseTo(0.3, 1); expect(sev.major / n).toBeCloseTo(0.1, 1)
})
test('midpointDays와 pitcherRest 값', () => {
  expect(midpointDays({ name: 'x', severity: 'minor', minDays: 2, maxDays: 10 })).toBe(6)
  expect(pitcherRest(100, true)).toBe(5); expect(pitcherRest(36, false)).toBe(3); expect(pitcherRest(25, false)).toBe(2); expect(pitcherRest(10, false)).toBe(1)
})
test('부상 이름은 투수·타자와 시점에 맞게 나온다', () => {
  const r = createRng(5)
  const names = (pitcher: boolean, moment?: 'training' | 'game' | 'after') => {
    const seen = new Set<string>()
    for (let i = 0; i < 4000; i++) seen.add(rollInjury(r, { pitcher, pitches: 100, fatigue: 100, risk: 1000, moment })!.name)
    return seen
  }
  expect(new Set([...names(true), ...names(false)]).size).toBe(29)
  expect(names(true).has('유구골 골절')).toBe(false)
  expect(names(false).has('팔꿈치 인대 파열')).toBe(false)
  expect(names(false, 'training').has('사구 타박상')).toBe(false)
  expect(names(false, 'after').has('뇌진탕')).toBe(false)
  expect(names(false, 'game').has('사구 타박상')).toBe(true)
})
