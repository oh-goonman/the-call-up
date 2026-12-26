import { coachTarget, followCoach, logEffort, seasonGrowth } from '../../src/career/coach-trust'
import type { DayReport } from '../../src/career/day'
import { COACH_TRUST } from '../../src/career/rules'
import { applyAction } from '../../src/career/training'
import { myRatings, myStatus } from '../../src/career/world'
import { npcOf } from '../../src/npc/state'
import { newWorld } from './fixtures'

const season = () => { const w = newWorld(1); w.phase = 'season'; w.dayIndex = 30; w.me.startRatings = myRatings(w); return w }
const report = (w: ReturnType<typeof newWorld>, played: boolean | null): DayReport => ({ dayIndex: w.dayIndex, games: 1, postponed: 0, myInjury: null, myRecovered: false,
  myGame: played === null ? null : { played } as DayReport['myGame'] })
/** 내 선수의 모든 능력치를 d만큼 바꾼다(성장) */
const grow = (w: ReturnType<typeof newWorld>, d: number) => { const p = w.players[w.me.playerId], r = (p.position === 'P' ? p.pitch : p.bat) as unknown as Record<string, number>; for (const k of Object.keys(r)) r[k] += d }

test('노력 기록: 훈련한 날·다쳐서 쉰 날·경기에 빠지고 쉰 날은 한 날, 뛰면서 훈련만 거른 날은 안 한 날', () => {
  const day = (setup: (w: ReturnType<typeof newWorld>) => void, played: boolean | null) => {
    const w = season(); setup(w); logEffort(w, report(w, played)); return w.me.effort
  }
  expect(day(w => applyAction(w, { kind: 'allround' }), true)).toBe('1')
  expect(day(w => applyAction(w, { kind: 'rest' }), true)).toBe('0')
  expect(day(w => applyAction(w, { kind: 'rest' }), false)).toBe('1')
  expect(day(w => applyAction(w, { kind: 'rest' }), null)).toBe('1')
  expect(day(w => { applyAction(w, { kind: 'rest' }); myStatus(w).injury = { name: 't', daysLeft: 3, spec: { name: 't', severity: 'minor', minDays: 2, maxDays: 5 } } }, true)).toBe('1')
  const w = season(); w.me.effort = '1'.repeat(40); logEffort(w, report(w, true)); expect(w.me.effort).toHaveLength(COACH_TRUST.window)
})

test('목표값: 노력과 올 시즌 성장으로 정해지고, 기록이 적으면 정하지 않는다', () => {
  const w = season()
  w.me.effort = '1'.repeat(3); expect(coachTarget(w)).toBeNull()
  w.me.effort = '1'.repeat(28); expect(coachTarget(w)).toBeCloseTo(COACH_TRUST.base + COACH_TRUST.effort, 6)
  w.me.effort = '0'.repeat(28); expect(coachTarget(w)).toBeCloseTo(COACH_TRUST.base, 6)
  w.me.effort = '1'.repeat(28); grow(w, 3); expect(seasonGrowth(w)).toBeCloseTo(3, 6)
  expect(coachTarget(w)).toBeCloseTo(COACH_TRUST.base + COACH_TRUST.effort + COACH_TRUST.growth, 6)
  grow(w, -4) // 시즌 초보다 1 떨어짐: 성장 몫은 −1/3까지만 깎인다
  expect(coachTarget(w)).toBeCloseTo(COACH_TRUST.base + COACH_TRUST.effort - COACH_TRUST.growth / 3, 6)
})

test('매주 목표값으로 조금씩 다가가고, 꾸준히 훈련해도 한 시즌에 100에 닿지 않는다', () => {
  const w = season(); w.me.effort = '1'.repeat(28)
  const coach = npcOf(w, 'coach'); coach.trust = 50
  followCoach(w); expect(coach.trust).toBeCloseTo(50 + COACH_TRUST.step, 6) // 처음에는 한 주 최대치
  for (let i = 1; i < 26; i++) followCoach(w) // 한 시즌(약 26주)
  expect(coach.trust).toBeGreaterThan(65); expect(coach.trust).toBeLessThan(COACH_TRUST.base + COACH_TRUST.effort)
  // 말로 얻은 신뢰가 목표+slack보다 높으면 더 빨리 내려온다
  coach.trust = 100; followCoach(w); expect(coach.trust).toBeCloseTo(100 - COACH_TRUST.overStep, 6)
  // 훈련을 거르면 목표가 내려가 신뢰도 내려간다
  coach.trust = 70; w.me.effort = '0'.repeat(28); followCoach(w); expect(coach.trust).toBeLessThan(70)
})
