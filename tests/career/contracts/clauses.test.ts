import { describe, expect, it } from 'vitest'
import { clauseError, clausesOf, salaryFor, valueK } from '../../../src/career/clauses'
import { ruleDecisions, type Decisions } from '../../../src/career/decisions'
import { offerTerms, openTalk, teamCap } from '../../../src/career/negotiation'
import { MIN_SALARY_K } from '../../../src/career/rules'
import { emptyStat, type Talk, type Terms } from '../../../src/career/world'
import { newWorld } from '../../support/career'

const w = newWorld(1)
const base = { years: 4, salaryK: 10_000 }

describe('valueK · salaryFor', () => {
  it('조항 없으면 연봉이 곧 가치', () => expect(valueK(w, base)).toBe(10_000))
  it('계약금은 연수로 나눠 더한다', () => expect(valueK(w, { ...base, bonusK: 4_000 })).toBe(11_000))
  it('유예는 가치를 낮춘다', () => {
    const v = valueK(w, { ...base, deferPct: 0.5 })
    expect(v).toBeLessThan(10_000)
    expect(v).toBeGreaterThan(5_000)
  })
  it('인센티브는 달성 가능성만큼 더한다', () => {
    const s = newWorld(1)
    const t: Terms = { ...base, incentive: { kind: 'ip', target: 100, bonusK: 1_000 } }
    expect(valueK(s, t)).toBe(10_300)
    s.stats[s.me.playerId] = emptyStat()
    s.stats[s.me.playerId].pitch.outs = 300
    expect(valueK(s, t)).toBe(10_800)
    expect(valueK(s, { ...base, incentive: { kind: 'award', target: 1, bonusK: 1_000 } })).toBe(10_150)
  })
  it('salaryFor는 valueK의 역', () => {
    const t = { ...base, bonusK: 4_000, deferPct: 0.3, noTrade: true }
    const s = salaryFor(w, 12_000, t)
    expect(valueK(w, { ...t, salaryK: s })).toBeLessThanOrEqual(12_000)
    expect(valueK(w, { ...t, salaryK: s + 2 })).toBeGreaterThan(12_000)
  })
  it('clausesOf는 연수·연봉·마이너·빈 값을 뺀다', () =>
    expect(clausesOf({ ...base, minor: true, bonusK: 0, noTrade: false, deferPct: undefined, noDemotion: true })).toEqual({ noDemotion: true }))
  it('잘못된 조항', () => {
    const bads: Partial<Terms>[] = [
      { bonusK: -1 }, { bonusK: 1.5 }, { bonusK: 40_001 }, { deferPct: 0.6 }, { deferPct: NaN }, { optOutAfter: 4 }, { optOutAfter: 0 },
      { incentive: { kind: 'pa', target: 0, bonusK: 100 } }, { incentive: { kind: 'pa', target: 1, bonusK: 10_001 } },
      { option: { by: 'club', salaryK: MIN_SALARY_K - 1 } },
    ]
    for (const bad of bads) expect(clauseError({ ...base, ...bad })).not.toBeNull()
    expect(clauseError({ ...base, bonusK: 40_000, deferPct: 0.5, optOutAfter: 3, option: { by: 'mutual', salaryK: MIN_SALARY_K } })).toBeNull()
  })
})

function setup(kind: Talk['kind'] = 'extension') {
  const s = newWorld(1), me = s.me.playerId, t = s.me.teamId
  const bat = s.players[me].bat
  for (const k of Object.keys(bat) as (keyof typeof bat)[]) bat[k] = 70
  s.status[me].mlbDays = 4 * 172
  s.status[me].contract = { salaryK: 3000, yearsLeft: 1 }
  for (const f of Object.values(s.forty)) for (const id of f) if (id !== me) s.status[id].contract = { salaryK: MIN_SALARY_K, yearsLeft: 1 }
  openTalk(s, kind, t, null)
  return { s, t, cap: teamCap(s, t, kind)!, talk: s.me.talks[0] }
}
const counter = (salaryK: number, years: number): Decisions =>
  ({ ...ruleDecisions, negotiate: async () => ({ action: 'counter', salaryK, years, line: '' }) })

describe('offerTerms 조항', () => {
  it('큰 계약금을 요구하면 합의 연봉이 그만큼 낮아진다', async () => {
    const finals: Terms[] = []
    for (const bonusK of [0, 10_000]) {
      const { s, t, cap, talk } = setup()
      const salaryK = salaryFor(s, cap.salaryK, { ...cap, bonusK })
      while (talk.state === 'open') await offerTerms(s, t, { salaryK, years: cap.years, bonusK }, ruleDecisions)
      expect(talk.state).toBe('agreed')
      expect(valueK(s, talk.terms)).toBeLessThanOrEqual(cap.salaryK + 1)
      finals.push(talk.terms)
    }
    expect(finals[1].bonusK).toBe(10_000)
    expect(finals[1].salaryK).toBeLessThan(finals[0].salaryK)
  })
  it('LLM이 한도 초과를 답해도 valueK가 한도 이내(연수를 줄인 역제안 포함)', async () => {
    const { s, t, cap, talk } = setup(), clauses = { bonusK: 5_000, deferPct: 0.5, optOutAfter: 1 }
    const salaryK = salaryFor(s, cap.salaryK, { ...cap, ...clauses })
    expect(await offerTerms(s, t, { ...clauses, salaryK, years: cap.years }, counter(999_999, 1))).toBe('counter')
    expect(talk.terms.years).toBe(1)
    expect(talk.terms.optOutAfter).toBeUndefined()
    expect(talk.terms.bonusK).toBe(5_000)
    expect(valueK(s, talk.terms)).toBeLessThanOrEqual(cap.salaryK + 1)
  })
  it.each([
    ['연수를 줄여 조항이 빠지면', (y: number) => y, 1],
    ['연수를 늘리면', () => 1, 7],
  ])('역제안이 %s 연봉 범위를 다시 잡는다', async (_, demandYears, years) => {
    const { s, t, cap, talk } = setup(), y = demandYears(cap.years)
    const bonusK = Math.floor(cap.salaryK / 3) * y
    const salaryK = salaryFor(s, cap.salaryK, { salaryK: 0, years: y, bonusK })
    expect(await offerTerms(s, t, { salaryK, years: y, bonusK }, counter(999_999, years))).toBe('counter')
    const kept = years < y ? {} : { bonusK }
    expect(talk.terms).toEqual({ ...kept, years, salaryK: salaryFor(s, cap.salaryK, { ...kept, salaryK: 0, years }) })
    expect(talk.terms.salaryK).toBeGreaterThan(salaryK)
  })
  it('한도를 넘는 계약금 폭탄은 조항 없는 역제안', async () => {
    const { s, t, cap, talk } = setup()
    const salaryK = cap.salaryK - 100 // 연봉만 보면 한도 안
    expect(await offerTerms(s, t, { salaryK, years: cap.years, bonusK: salaryK * cap.years }, counter(999_999, cap.years))).toBe('counter')
    expect(talk.terms).toEqual({ salaryK: cap.salaryK, years: cap.years })
    expect(s.status[s.me.playerId].contract).toEqual({ salaryK: 3000, yearsLeft: 1 })
  })
  it('조정 협상의 조항 요구와 잘못된 조항은 Error', async () => {
    const a = setup('arbitration')
    await expect(offerTerms(a.s, a.t, { salaryK: 3000, years: 1, noTrade: true }, ruleDecisions)).rejects.toThrow()
    const e = setup()
    await expect(offerTerms(e.s, e.t, { salaryK: 3000, years: 2, deferPct: 0.9 }, ruleDecisions)).rejects.toThrow()
    expect(a.talk.round + e.talk.round).toBe(0)
  })
})
