import { beforeEach, describe, expect, it, vi } from 'vitest'
import { stepDay } from '../../src/career/career'
import { ruleDecisions } from '../../src/career/decisions'
import { newWorld, nextWeek } from './fixtures'
import { FRONT_PROSPECT } from '../../src/career/front-prospect'
for (const p of Object.values(FRONT_PROSPECT)) Object.assign(p, { prospect: 1, protect: 0, lean: 0 })

const calls = vi.hoisted(() => ({ n: 0 }))
vi.mock('../../src/career/trade', async orig => {
  const actual = await orig<typeof import('../../src/career/trade')>()
  return { ...actual, runTrades: (...a: Parameters<typeof actual.runTrades>) => { calls.n++; return actual.runTrades(...a) } }
})
beforeEach(() => { calls.n = 0 })

describe('runTrades 호출 지점', () => {
  it('비시즌에는 트레이드 창이 열리는 주(3주차)부터 매주 부른다', async () => {
    const w = newWorld(); w.phase = 'offseason'; w.offseasonWeek = 2
    await nextWeek(w, ruleDecisions); expect(calls.n).toBe(0)
    await nextWeek(w, ruleDecisions); expect(calls.n).toBe(1)
    await nextWeek(w, ruleDecisions); expect(calls.n).toBe(2)
  })
  it('시즌 중에는 dayIndex가 14의 배수가 되는 날에만 부른다', async () => {
    const w = newWorld(); w.dayIndex = 40 // 하루 뒤 41
    await stepDay(w, { kind: 'rest' }, ruleDecisions, { fast: true }); expect(calls.n).toBe(0)
    w.dayIndex = 55 // 하루 뒤 56 = 14*4
    await stepDay(w, { kind: 'rest' }, ruleDecisions, { fast: true })
    expect(w.dayIndex % 14).toBe(0); expect(calls.n).toBe(1)
  })
})
