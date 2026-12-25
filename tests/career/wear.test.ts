import { expect, test } from 'vitest'
import { easeWear, recoveryMult, WEAR, wearDay, wearOf, wearPitch, wearRisk, wearSeason } from '../../src/career/wear'
import { bodyTalks } from '../../src/career/medical'
import { autoRest } from '../../src/career/training'
import type { PlayerStatus } from '../../src/career/world'
import { newWorld } from './fixtures'

const st = (o: Partial<PlayerStatus> = {}) => ({ fatigue: 0, injury: null, il: null, ...o }) as PlayerStatus

test('누적 피로: 경기에 나온 날은 그날 피로만큼 쌓이고, 쉰 날·부상 중에는 빠진다. 0~100', () => {
  const s = st({ fatigue: 35 }); wearDay(s, true); expect(wearOf(s)).toBeCloseTo(1)
  wearDay(st({ fatigue: 3 }), true)
  const r = st({ fatigue: 50, wear: 10 }); wearDay(r, false); expect(r.wear).toBeCloseTo(10 - WEAR.restDecay)
  const h = st({ wear: 10, il: {} as never }); wearDay(h, true); expect(h.wear).toBeCloseTo(10 - WEAR.ilDecay)
  const p = st(); wearPitch(p, 110); expect(p.wear).toBeCloseTo(110 / WEAR.pitchDiv)
  const top = st({ wear: 99.5, fatigue: 100 }); wearDay(top, true); expect(top.wear).toBe(100)
  const low = st({ wear: 0.2 }); wearDay(low, false); expect(low.wear).toBeUndefined() // 0이면 저장하지 않는다
})
test('누적이 높을수록 피로가 덜 풀리고 부상 위험이 오른다. 새 시즌에는 대부분 풀린다', () => {
  expect(recoveryMult(st())).toBe(1); expect(recoveryMult(st({ wear: 100 }))).toBeCloseTo(1 - WEAR.recovery)
  expect(wearRisk(st({ wear: 100 })) / wearRisk(st())).toBeCloseTo(1 + WEAR.risk)
  const s = st({ wear: 80 }); wearSeason(s, 15); expect(s.wear).toBeCloseTo(80 * WEAR.seasonKeep + 15)
  easeWear(s, 100); expect(wearOf(s)).toBe(0)
})
test('자동 진행은 누적 피로가 높으면 일찍 쉬고, 메디컬은 누적 70부터 몸 관리 면담', () => {
  const w = newWorld(1), me = w.status[w.me.playerId]
  me.fatigue = 50
  expect(autoRest(w, { kind: 'batting' }, true)).toBe(false) // 50 + 7 + 6 = 63 < 70
  me.wear = 60
  expect(autoRest(w, { kind: 'batting' }, true)).toBe(true)  // 기준이 70 − 12 = 58로 내려간다
  me.fatigue = 0; me.wear = WEAR.talk
  expect(bodyTalks(w, { myGame: null } as never).some(p => p.topic === 'medical.wear')).toBe(true)
  me.wear = WEAR.talk - 1
  expect(bodyTalks(w, { myGame: null } as never).some(p => p.topic === 'medical.wear')).toBe(false)
})
