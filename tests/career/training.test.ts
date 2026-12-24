import { myPlayer, myStatus } from '../../src/career/world'
import { vi } from 'vitest'
import { absDay } from '../../src/career/form'
import { addBoost, applyAction, validateAction, weakestRatings } from '../../src/career/training'
import type { MyAction, World } from '../../src/career/world'
import { TRAIN_SKILL_GAIN, trainTaper } from '../../src/career/rules'
import { newWorld, pitcherInput } from './fixtures'

vi.mock('../../src/career/coach-effect', async orig => ({ ...(await orig<typeof import('../../src/career/coach-effect')>()), trainMult: () => 1 }))   // 이 시험은 코치 성향과 무관한 훈련 값을 본다

const snap = (w: World) => JSON.stringify([w.status, w.players, w.me, w.news])
const hurt = (w: World) => { myStatus(w).injury = { name: 't', daysLeft: 9, spec: { name: 't', severity: 'minor', minDays: 2, maxDays: 10 } } }

test('(RF5) 투수에게 타격 훈련, 야수에게 투구 훈련, 부상 중 타격 훈련은 거부되고 상태가 그대로다', () => {
  const p = newWorld(1, pitcherInput), h = newWorld(1)
  const bad: [World, MyAction, string][] = [[p, { kind: 'batting' }, '투수'], [p, { kind: 'fielding' }, '투수'], [h, { kind: 'pitching' }, '야수']]
  for (const [w, a, word] of bad) {
    const before = snap(w)
    expect(validateAction(w, a)).toContain(word)
    expect(() => applyAction(w, a)).toThrow()
    expect(snap(w)).toBe(before)
  }
  hurt(h)
  const before = snap(h)
  for (const a of [{ kind: 'batting' }, { kind: 'fielding' }, { kind: 'conditioning' }] as MyAction[]) {
    expect(validateAction(h, a)).toContain('부상'); expect(() => applyAction(h, a)).toThrow()
  }
  expect(snap(h)).toBe(before)
  expect(validateAction(h, { kind: 'rest' })).toBeNull(); expect(validateAction(h, { kind: 'allround' })).toContain('휴식만')
  expect(validateAction(h, { kind: 'fielding', position: 'DH' as never })).not.toBeNull()
})
test('타격 훈련: exp contact 4, power 4, eye 3, 피로 +7', () => {
  const w = newWorld(1)
  applyAction(w, { kind: 'batting' })
  expect(myStatus(w).exp).toEqual({ contact: 4, power: 4, eye: 3 }); expect(myStatus(w).fatigue).toBe(7)
})
test('투구·컨디셔닝 훈련 값', () => {
  const p = newWorld(1, pitcherInput)
  applyAction(p, { kind: 'pitching' })
  expect(myStatus(p).exp).toEqual({ velocity: 3, stuff: 3, movement: 3, control: 3, command: 3 }); expect(myStatus(p).fatigue).toBe(7)
  applyAction(p, { kind: 'conditioning' })
  expect(myStatus(p).exp.stamina).toBe(4); expect(myStatus(p).fatigue).toBe(15)
  const h = newWorld(1)
  applyAction(h, { kind: 'conditioning' }); expect(myStatus(h).exp).toEqual({ speed: 4 }); expect(myStatus(h).fatigue).toBe(8)
})
test('휴식은 피로 −30, 0 아래로 내려가지 않는다. 피로 상한 100', () => {
  const w = newWorld(1)
  myStatus(w).fatigue = 20; applyAction(w, { kind: 'rest' }); expect(myStatus(w).fatigue).toBe(0)
  myStatus(w).fatigue = 95; applyAction(w, { kind: 'conditioning' }); expect(myStatus(w).fatigue).toBe(100)
})
test('수비 훈련은 연습 포지션 숙련도를 올리고 70이 되면 연습 목록에서 빠진다', () => {
  const w = newWorld(1)
  myPlayer(w).posSkill!['2B'] = 69.9; myStatus(w).practice = ['2B']
  applyAction(w, { kind: 'fielding' })
  expect(myStatus(w).exp).toEqual({ fielding: 4, arm: 2 }); expect(myStatus(w).fatigue).toBe(6)
  expect(myPlayer(w).posSkill!['2B']).toBeCloseTo(69.9 + TRAIN_SKILL_GAIN * trainTaper(69.9)); expect(myStatus(w).practice).toEqual([])
  expect(w.news.at(-1)!.text).toContain('2루수 포지션 가능')
  myStatus(w).practice = ['LF']
  const before = myPlayer(w).posSkill!['LF']
  applyAction(w, { kind: 'fielding', position: 'LF' })
  expect(myPlayer(w).posSkill!.LF).toBeCloseTo(before + TRAIN_SKILL_GAIN * trainTaper(before))
})
test('weakestRatings: 낮은 순, 투수는 투구 능력치', () => {
  const w = newWorld(1, pitcherInput)
  const r = weakestRatings(myPlayer(w))
  expect(r).toHaveLength(6)
  expect(myPlayer(w).pitch![r[0] as 'stuff']).toBeLessThanOrEqual(myPlayer(w).pitch![r[5] as 'stuff'])
  expect(weakestRatings(myPlayer(newWorld(1)))).toHaveLength(6)
})
test('boost: 맞는 능력치 경험치가 올라간다, all은 전부, uses 1은 한 번만', () => {
  const w = newWorld(1)
  addBoost(w, { rating: 'eye', mult: 2, until: absDay(w) })
  applyAction(w, { kind: 'batting' })
  expect(myStatus(w).exp).toEqual({ contact: 4, power: 4, eye: 6 })
  const a = newWorld(1)
  addBoost(a, { rating: 'all', mult: 2, until: absDay(a), uses: 1 })
  applyAction(a, { kind: 'batting' })
  expect(myStatus(a).exp).toEqual({ contact: 8, power: 8, eye: 6 }); expect(a.me.boosts ?? []).toEqual([])
  applyAction(a, { kind: 'batting' })
  expect(myStatus(a).exp).toEqual({ contact: 12, power: 12, eye: 9 })
  const old = newWorld(1)
  addBoost(old, { rating: 'all', mult: 2, until: absDay(old) - 1 })
  applyAction(old, { kind: 'batting' })
  expect(myStatus(old).exp).toEqual({ contact: 4, power: 4, eye: 3 })
})
test('휴식은 boost를 소모하지 않는다', () => {
  const w = newWorld(1)
  addBoost(w, { rating: 'all', mult: 2, until: absDay(w), uses: 1 })
  addBoost(w, { rating: 'speed', mult: 2, until: absDay(w), uses: 1 })
  applyAction(w, { kind: 'rest' })
  expect(w.me.boosts!.map(b => b.uses)).toEqual([1, 1])
  applyAction(w, { kind: 'batting' }) // speed를 올리지 않는 훈련은 speed 효과를 남긴다
  expect(w.me.boosts!.map(b => b.rating)).toEqual(['speed'])
})

test('수비 훈련 포지션은 주 포지션과 변경·확대가 확정된 포지션만 연다', () => {
  const w = newWorld(1), a: MyAction = { kind: 'fielding', position: '2B' }
  expect(validateAction(w, { kind: 'fielding', position: 'SS' })).toBeNull()
  expect(validateAction(w, a)).toContain('확대')
  myStatus(w).practice = ['2B']
  expect(validateAction(w, a)).toBeNull()
  expect(validateAction(w, { kind: 'fielding', position: '3B' })).not.toBeNull()
  myStatus(w).practice = []; myPlayer(w).posSkill!['2B'] = 70 // 연습을 마친 포지션은 계속 연다
  expect(validateAction(w, a)).toBeNull()
})

test('수비 훈련에서 포지션을 고르지 않으면 주 포지션 숙련도가 오른다', () => {
  const w = newWorld(1), p = w.players[w.me.playerId]
  p.posSkill!.SS = 60
  applyAction(w, { kind: 'fielding' })
  expect(p.posSkill!.SS).toBeGreaterThan(60)
})
