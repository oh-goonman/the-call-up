import { beforeEach, describe, expect, it, vi } from 'vitest'
import { advanceWeek, stepDay } from '../../src/career/career'
import { ruleDecisions } from '../../src/career/decisions'
import { newWorld } from './fixtures'

const calls = vi.hoisted(() => ({ n: 0 }))
vi.mock('../../src/career/trade', async orig => {
  const actual = await orig<typeof import('../../src/career/trade')>()
  return { ...actual, runTrades: (...a: Parameters<typeof actual.runTrades>) => { calls.n++; return actual.runTrades(...a) } }
})
beforeEach(() => { calls.n = 0 })

describe('runTrades 호출 지점', () => {
  it('비시즌 3주차에서만 부른다', async () => {
    const w = newWorld(); w.phase = 'offseason'; w.offseasonWeek = 2
    await advanceWeek(w, ruleDecisions); expect(calls.n).toBe(0)
    await advanceWeek(w, ruleDecisions); expect(calls.n).toBe(1)
    await advanceWeek(w, ruleDecisions); expect(calls.n).toBe(1)
  })
  it('시즌 중에는 dayIndex가 14의 배수가 되는 날에만 부른다', async () => {
    const w = newWorld(); w.dayIndex = 40 // 하루 뒤 41
    await stepDay(w, { kind: 'rest' }, ruleDecisions, { fast: true }); expect(calls.n).toBe(0)
    w.dayIndex = 55 // 하루 뒤 56 = 14*4
    await stepDay(w, { kind: 'rest' }, ruleDecisions, { fast: true })
    expect(w.dayIndex % 14).toBe(0); expect(calls.n).toBe(1)
  })
})
