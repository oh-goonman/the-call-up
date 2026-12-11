import { describe, expect, it } from 'vitest'
import { addSigningBonus, payOutstanding, settleSeasonMoney } from '../../src/career/money'
import { sign } from '../../src/career/negotiation'
import { advanceWeek, requestRetire } from '../../src/career/offseason'
import { stepDay } from '../../src/career/career'
import { ruleDecisions } from '../../src/career/decisions'
import { emptyStat, type Contract, type Talk, type Terms, type World } from '../../src/career/world'
import { newWorld } from './fixtures'

function setup(contract: Contract | null = null) {
  const w = newWorld(1)
  w.me.agent.feePct = 0
  w.me.earningsK = 0 // 입단 계약금 제외
  w.me.level = 'MLB'
  w.status[w.me.playerId].contract = contract
  return w
}
const signed = (w: World, terms: Terms, kind: Talk['kind'] = 'fa') =>
  sign(w, { kind, teamId: w.me.teamId, round: 0, state: 'open', terms, history: [], deadlineWeek: null }, terms, '합의')
const total = (w: World) => w.me.payments.reduce((n, p) => n + p.amountK, 0)

describe('서명', () => {
  it('조항이 계약에 남고 옵트아웃은 남은 연수로 바뀐다', () => {
    const w = setup()
    w.phase = 'offseason'; w.offseasonWeek = 4
    signed(w, { years: 5, salaryK: 2000, noTrade: true, deferPct: 0.2, optOutAfter: 2 })
    expect(w.status[w.me.playerId].contract).toStrictEqual({ noTrade: true, deferPct: 0.2, salaryK: 2000, yearsLeft: 5, optOutAt: 3 })
  })
  it('계약금 3년 분할: 해마다 하나, 첫 해에 나머지', () => {
    const w = setup()
    signed(w, { years: 3, salaryK: 1000, bonusK: 1000 })
    expect(w.me.payments).toEqual([{ year: w.year, amountK: 334 }, { year: w.year + 1, amountK: 333 }, { year: w.year + 2, amountK: 333 }])
  })
  it('비시즌 계약금은 다음 해부터', () => {
    const w = setup()
    w.phase = 'offseason'
    addSigningBonus(w, { years: 2, salaryK: 1000, bonusK: 100 })
    expect(w.me.payments.map(p => p.year)).toEqual([w.year + 1, w.year + 2])
  })
})

describe('시즌 정산', () => {
  it('유예분은 계약 종료 뒤에 받는다', () => {
    const w = setup({ salaryK: 1000, yearsLeft: 1, deferPct: 0.5 })
    expect(settleSeasonMoney(w, 0)).toBe(500)
    expect(w.me.earningsK).toBe(500)
    expect(w.me.payments).toEqual([1, 2, 3, 4, 5].map(k => ({ year: w.year + k, amountK: 100 })))
    w.status[w.me.playerId].contract = { salaryK: 1000, yearsLeft: 1 }
    w.year++
    expect(settleSeasonMoney(w, 0)).toBe(1100)
    expect(w.me.payments).toHaveLength(4)
  })
  it('수수료는 합계에서 한 번 뗀다', () => {
    const w = setup({ salaryK: 1000, yearsLeft: 1 })
    w.me.agent.feePct = 5
    w.me.payments = [{ year: w.year, amountK: 1000 }]
    expect(settleSeasonMoney(w, 0)).toBe(1900)
  })
  it('인센티브', () => {
    const paid = (kind: 'pa' | 'ip' | 'g' | 'allstar' | 'award', target: number, patch: (w: World) => void = () => {}, awards = 0) => {
      const w = setup({ salaryK: 1000, yearsLeft: 2, incentive: { kind, target, bonusK: 100 } })
      const s = (w.stats[w.me.playerId] = emptyStat())
      s.bat.pa = 500; s.pitch.outs = 299; s.g = 50
      patch(w)
      return settleSeasonMoney(w, awards) - 1000
    }
    expect(paid('pa', 500)).toBe(100)
    expect(paid('pa', 501)).toBe(0)
    expect(paid('ip', 100)).toBe(0)
    expect(paid('g', 50)).toBe(100)
    expect(paid('pa', 500, w => { w.me.level = 'AAA' })).toBe(0)
    expect(paid('allstar', 1)).toBe(0)
    expect(paid('allstar', 1, w => { w.allStars = { AL: [w.me.playerId], NL: [] } })).toBe(100)
    expect(paid('award', 1)).toBe(0)
    expect(paid('award', 1, () => {}, 1)).toBe(100)
  })
  it('시즌 중 연장: 옛 연봉·옛 인센티브로 정산하고 새 계약금은 한 번만', async () => {
    const w = setup({ salaryK: 1000, yearsLeft: 1, incentive: { kind: 'g', target: 1, bonusK: 100 } })
    w.stats[w.me.playerId] = { ...emptyStat(), g: 1 }
    signed(w, { years: 2, salaryK: 5000, bonusK: 600, incentive: { kind: 'g', target: 1, bonusK: 999 } }, 'extension')
    w.phase = 'postseason'; w.postseason = { round: 'done', series: [] } as never
    await stepDay(w, { kind: 'rest' }, ruleDecisions, { fast: true })
    expect(w.me.earningsK).toBe(1000 + 100 + 300)
    expect(w.me.payments).toEqual([{ year: w.year + 1, amountK: 300 }])
    expect(w.me.seasonContract).toBeNull()
  })
})

describe('은퇴', () => {
  it('남은 지급을 모두 받는다', () => {
    const w = setup()
    w.me.agent.feePct = 10
    w.me.payments = [{ year: w.year, amountK: 100 }, { year: w.year + 7, amountK: 900 }]
    requestRetire(w)
    expect(w.me.earningsK).toBe(900)
    expect(w.me.payments).toEqual([])
    payOutstanding(w)
    expect(w.me.earningsK).toBe(900)
  })
  it('강제 은퇴도 받는다', async () => {
    const w = setup()
    w.players[w.me.playerId].age = 45
    w.me.payments = [{ year: w.year + 3, amountK: 700 }]
    w.phase = 'offseason'; w.offseasonWeek = 1
    await advanceWeek(w, ruleDecisions)
    expect(w.me.retired).toBe(true)
    expect(w.me.earningsK).toBe(700)
  })
})
