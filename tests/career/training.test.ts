import { absDay } from '../../src/career/form'
import { addBoost, applyAction, validateAction, weakestRatings } from '../../src/career/training'
import type { MyAction, World } from '../../src/career/world'
import { newWorld, pitcherInput } from './fixtures'

const me = (w: World) => w.players[w.me.playerId]
const st = (w: World) => w.status[w.me.playerId]
const snap = (w: World) => JSON.stringify([w.status, w.players, w.me, w.news])
const hurt = (w: World) => { st(w).injury = { name: 't', daysLeft: 9, spec: { name: 't', severity: 'minor', minDays: 2, maxDays: 10 } } }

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
  expect(validateAction(h, { kind: 'rest' })).toBeNull(); expect(validateAction(h, { kind: 'coach' })).toBeNull()
  expect(validateAction(h, { kind: 'fielding', position: 'DH' as never })).not.toBeNull()
})
test('타격 훈련: exp contact 4, power 4, eye 3, 피로 +10', () => {
  const w = newWorld(1)
  applyAction(w, { kind: 'batting' })
  expect(st(w).exp).toEqual({ contact: 4, power: 4, eye: 3 }); expect(st(w).fatigue).toBe(10)
})
test('투구·컨디셔닝 훈련 값', () => {
  const p = newWorld(1, pitcherInput)
  applyAction(p, { kind: 'pitching' })
  expect(st(p).exp).toEqual({ velocity: 3, stuff: 3, movement: 3, control: 3 }); expect(st(p).fatigue).toBe(10)
  applyAction(p, { kind: 'conditioning' })
  expect(st(p).exp.stamina).toBe(4); expect(st(p).fatigue).toBe(22)
  const h = newWorld(1)
  applyAction(h, { kind: 'conditioning' }); expect(st(h).exp).toEqual({ speed: 4 }); expect(st(h).fatigue).toBe(12)
})
test('코치 보너스는 해당 능력치에 ×1.5로 한 번만 적용된다', () => {
  const w = newWorld(1)
  w.me.coachBonus = 'contact'
  applyAction(w, { kind: 'batting' })
  expect(st(w).exp.contact).toBe(6); expect(w.me.coachBonus).toBeNull()
  applyAction(w, { kind: 'batting' })
  expect(st(w).exp.contact).toBe(10)
  w.me.coachBonus = 'speed'
  applyAction(w, { kind: 'batting' }) // 이 훈련은 speed를 올리지 않으므로 보너스가 남는다
  expect(w.me.coachBonus).toBe('speed')
})
test('휴식은 피로 −30, 0 아래로 내려가지 않는다. 피로 상한 100', () => {
  const w = newWorld(1)
  st(w).fatigue = 20; applyAction(w, { kind: 'rest' }); expect(st(w).fatigue).toBe(0)
  st(w).fatigue = 95; applyAction(w, { kind: 'conditioning' }); expect(st(w).fatigue).toBe(100)
  applyAction(w, { kind: 'coach' }); expect(st(w).fatigue).toBe(100)
})
test('수비 훈련은 연습 포지션 숙련도를 올리고 70이 되면 연습 목록에서 빠진다', () => {
  const w = newWorld(1)
  me(w).posSkill!['2B'] = 69.5; st(w).practice = ['2B']
  applyAction(w, { kind: 'fielding' })
  expect(st(w).exp).toEqual({ fielding: 4, arm: 2 }); expect(st(w).fatigue).toBe(8)
  expect(me(w).posSkill!['2B']).toBe(71); expect(st(w).practice).toEqual([])
  expect(w.news.at(-1)!.text).toContain('2루수 포지션 가능')
  st(w).practice = ['LF']
  const before = me(w).posSkill!['LF']
  applyAction(w, { kind: 'fielding', position: 'LF' })
  expect(me(w).posSkill!.LF).toBe(before + 1.5)
})
test('weakestRatings: 낮은 순, 투수는 투구 능력치', () => {
  const w = newWorld(1, pitcherInput)
  const r = weakestRatings(me(w))
  expect(r).toHaveLength(5)
  expect(me(w).pitch![r[0] as 'stuff']).toBeLessThanOrEqual(me(w).pitch![r[4] as 'stuff'])
  expect(weakestRatings(me(newWorld(1)))).toHaveLength(6)
})
test('boost: 맞는 능력치 경험치가 올라간다, all은 전부, uses 1은 한 번만', () => {
  const w = newWorld(1)
  addBoost(w, { rating: 'eye', mult: 2, until: absDay(w) })
  applyAction(w, { kind: 'batting' })
  expect(st(w).exp).toEqual({ contact: 4, power: 4, eye: 6 })
  const a = newWorld(1)
  addBoost(a, { rating: 'all', mult: 2, until: absDay(a), uses: 1 })
  applyAction(a, { kind: 'batting' })
  expect(st(a).exp).toEqual({ contact: 8, power: 8, eye: 6 }); expect(a.me.boosts ?? []).toEqual([])
  applyAction(a, { kind: 'batting' })
  expect(st(a).exp).toEqual({ contact: 12, power: 12, eye: 9 })
  const old = newWorld(1)
  addBoost(old, { rating: 'all', mult: 2, until: absDay(old) - 1 })
  applyAction(old, { kind: 'batting' })
  expect(st(old).exp).toEqual({ contact: 4, power: 4, eye: 3 })
})
test('휴식은 boost를 소모하지 않는다', () => {
  const w = newWorld(1)
  addBoost(w, { rating: 'all', mult: 2, until: absDay(w), uses: 1 })
  addBoost(w, { rating: 'speed', mult: 2, until: absDay(w), uses: 1 })
  applyAction(w, { kind: 'rest' }); applyAction(w, { kind: 'coach' })
  expect(w.me.boosts!.map(b => b.uses)).toEqual([1, 1])
  applyAction(w, { kind: 'batting' }) // speed를 올리지 않는 훈련은 speed 효과를 남긴다
  expect(w.me.boosts!.map(b => b.rating)).toEqual(['speed'])
})
test('coachBonus와 겹치면 큰 쪽 하나만', () => {
  const w = newWorld(1)
  w.me.coachBonus = 'contact'
  addBoost(w, { rating: 'contact', mult: 2, until: absDay(w) })
  addBoost(w, { rating: 'contact', mult: 1.25, until: absDay(w) })
  applyAction(w, { kind: 'batting' })
  expect(st(w).exp.contact).toBe(8); expect(w.me.coachBonus).toBeNull()
})

test('수비 훈련 포지션은 주 포지션과 변경·확대가 확정된 포지션만 연다', () => {
  const w = newWorld(1), a: MyAction = { kind: 'fielding', position: '2B' }
  expect(validateAction(w, { kind: 'fielding', position: 'SS' })).toBeNull()
  expect(validateAction(w, a)).toContain('확대')
  st(w).practice = ['2B']
  expect(validateAction(w, a)).toBeNull()
  expect(validateAction(w, { kind: 'fielding', position: '3B' })).not.toBeNull()
  st(w).practice = []; me(w).posSkill!['2B'] = 70 // 연습을 마친 포지션은 계속 연다
  expect(validateAction(w, a)).toBeNull()
})

test('수비 훈련에서 포지션을 고르지 않으면 주 포지션 숙련도가 오른다', () => {
  const w = newWorld(1), p = w.players[w.me.playerId]
  p.posSkill!.SS = 60
  applyAction(w, { kind: 'fielding' })
  expect(p.posSkill!.SS).toBeGreaterThan(60)
})
