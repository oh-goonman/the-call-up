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
  expect(new Set([...names(true), ...names(false)]).size).toBe(30)
  expect(names(true).has('유구골 골절')).toBe(false)
  expect(names(false).has('팔꿈치 인대 파열')).toBe(false)
  expect(names(false, 'training').has('사구 타박상')).toBe(false)
  expect(names(false, 'after').has('뇌진탕')).toBe(false)
  expect(names(false, 'game').has('사구 타박상')).toBe(true)
})

import { PART_KO, causeNoun, howText, injuryLabel } from '../../src/career/injury-cause'
const rolls = (o: Parameters<typeof rollInjury>[1], n = 4000) => { const r = createRng(7), out: NonNullable<ReturnType<typeof rollInjury>>[] = []; for (let i = 0; i < n * 20 && out.length < n; i++) { const s = rollInjury(r, { ...o, risk: 30 }); if (s) out.push(s) } return out }
test('부상에는 부위와 원인이 붙고 원인에 맞는 부상이 뽑힌다', () => {
  const pit = rolls({ pitcher: true, pitches: 500, fatigue: 50, moment: 'after', causes: [['pitch:slider', 1]] })
  expect(pit.every(s => s.cause === 'pitch:slider' && s.part)).toBe(true)
  expect(pit.filter(s => s.part === 'elbow' || s.part === 'forearm').length).toBeGreaterThan(pit.filter(s => s.part === 'hand').length)   // 슬라이더는 팔꿈치·전완 쪽
  const hbp = rolls({ pitcher: false, pitches: 0, fatigue: 50, moment: 'game', causes: [['hbp', 1]] })
  expect(hbp.every(s => s.cause === 'hbp' || s.cause === 'load')).toBe(true)
  expect(hbp.some(s => s.name === '사구 타박상')).toBe(true)
  expect(hbp.every(s => !['팔꿈치 염증', '손가락 물집'].includes(s.name)))   // 타자에게 투수 부상은 없다
})
test('원인에 맞는 부상이 없으면 피로·누적으로 본다', () => {
  const s = rolls({ pitcher: true, pitches: 500, fatigue: 50, moment: 'training', causes: [['hbp', 1]] }, 200)
  expect(s.every(x => x.cause === 'load')).toBe(true)
})
test('부상 설명과 이력 이름', () => {
  expect(howText('5회', 'pitch:slider')).toBe('5회 슬라이더 투구 중')
  expect(howText('경기 후', 'slide')).toBe('경기 후 검진(슬라이딩)')
  expect(injuryLabel({ name: '팔꿈치 염증', part: 'elbow', cause: 'pitch:four' })).toBe(`팔꿈치 염증 (${PART_KO.elbow} · ${causeNoun('pitch:four')})`)
  expect(injuryLabel({ name: '예전 부상' })).toBe('예전 부상')
})

import { scarOf } from '../../src/career/injury-scar'
import { INJURY_FX, PART_DAYS } from '../../src/career/status'
import { newWorld } from './fixtures'
test('부위별 회복 일수: 팔꿈치 인대는 길고 손가락은 짧다', () => {
  const days = (name: string) => { const s = rolls({ pitcher: true, pitches: 500, fatigue: 50, moment: 'after', causes: [['pitch:four', 1]] }, 3000).find(x => x.name === name); return s ? [s.minDays, s.maxDays] : null }
  expect(days('팔꿈치 인대 파열')).toEqual([Math.round(41 * PART_DAYS.elbow * 1.25), Math.round(120 * PART_DAYS.elbow * 1.25)])
  expect(days('손가락 물집')).toEqual([Math.round(2 * PART_DAYS.hand), Math.round(10 * PART_DAYS.hand)])
})
test('1년 안에 다친 부위는 더 자주 다시 뽑힌다', () => {
  const share = (recent?: { part: 'elbow'; major: boolean }[]) => { const s = rolls({ pitcher: true, pitches: 500, fatigue: 50, moment: 'after', causes: [['pitch:four', 1]], recent }, 3000); return s.filter(x => x.part === 'elbow').length / s.length }
  expect(share([{ part: 'elbow', major: false }])).toBeGreaterThan(share() * 1.5)
  expect(share([{ part: 'elbow', major: true }])).toBeGreaterThan(share([{ part: 'elbow', major: false }]))
})
test('큰 부상 뒤 후유증: 팔은 구속·구위, 하체는 주력. 작은 부상은 없다', () => {
  const w = newWorld(1), me = w.me.playerId
  const major = (part: 'elbow' | 'knee' | 'head' | 'hand') => ({ name: 'x', severity: 'major' as const, minDays: 41, maxDays: 120, part })
  let hit = 0, none = 0
  for (let d = 0; d < 300; d++) { w.dayIndex = d; if (scarOf(w, me, major('elbow'))) hit++; if (scarOf(w, me, { ...major('elbow'), severity: 'minor' })) none++ }
  expect(none).toBe(0)
  const isP = w.players[me].position === 'P'
  expect(hit).toBeGreaterThan(isP ? 90 : 60)   // 투수는 팔꿈치 50%, 타자는 팔꿈치(송구) 50%
  w.status[me].prog = {}
  const k = (() => { for (let d = 0; d < 300; d++) { w.dayIndex = d; const r = scarOf(w, me, major(isP ? 'elbow' : 'knee')); if (r) return r } return null })()
  expect(k).toBe(isP ? ((w.status[me].prog!.velocity ?? 0) < 0 ? 'velocity' : 'stuff') : 'speed')
  expect(Object.values(w.status[me].prog!).some(v => v! < 0)).toBe(true)
  for (let d = 0; d < 100; d++) { w.dayIndex = d; expect(scarOf(w, me, major('head'))).toBeNull() }
  INJURY_FX.scar = false
  try { expect(scarOf(w, me, major('elbow'))).toBeNull() } finally { INJURY_FX.scar = true }
})
