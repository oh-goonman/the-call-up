import { myStatus } from '../../../src/career/world'
import { vi } from 'vitest'
import { applyAction, validateAction } from '../../../src/career/training'
import type { MyAction, World } from '../../../src/career/world'
import { newWorld, pitcherInput } from '../../support/career'

vi.mock('../../../src/career/coach-effect', async orig => ({ ...(await orig<typeof import('../../../src/career/coach-effect')>()), trainMult: () => 1 }))   // 이 시험은 코치 성향과 무관한 훈련 값을 본다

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

test('비시즌 약점 과제를 고르면 그 겨울 훈련에서 그 능력치 경험치가 더 쌓인다', () => {
  const run = (kind: 'batting' | 'rest', phase: World['phase'], year: number) => {
    const w = newWorld(1)
    w.phase = phase; w.me.focus = { year, key: 'eye', rating: 'eye' }
    applyAction(w, { kind })
    return myStatus(w).exp.eye ?? 0
  }
  const y = newWorld(1).year, plain = run('batting', 'offseason', y - 1)
  expect([run('batting', 'offseason', y) - plain, run('batting', 'season', y) - plain, run('rest', 'offseason', y)]).toEqual([5, 0, 0])
})
