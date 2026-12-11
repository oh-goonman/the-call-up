import { describe, expect, it } from 'vitest'
import { marketEstimate } from '../../src/career/agents'
import { ruleDecisions } from '../../src/career/decisions'
import { closeTalks, delegate, openArbitration, rejectTalk, requestExtension, signWith } from '../../src/career/my-contract'
import { acceptTalk, arbFair, offerTerms, openTalk } from '../../src/career/negotiation'
import { addToForty } from '../../src/career/roster'
import { AGENT_ASK, MIN_SALARY_K, SERVICE_DAYS_PER_YEAR } from '../../src/career/rules'
import { clubOf, type World } from '../../src/career/world'
import { newWorld } from './fixtures'

function setup(seed = 1) {
  const w = newWorld(), me = w.me.playerId, bat = w.players[me].bat
  w.seed = seed
  for (const k of Object.keys(bat) as (keyof typeof bat)[]) bat[k] = 70
  addToForty(w, clubOf(w, me).split(':')[0], me)
  w.status[me].mlbDays = 4 * SERVICE_DAYS_PER_YEAR
  w.status[me].contract = { salaryK: 1000, yearsLeft: 1 }
  // 픽스처는 예산을 넘겨 있으므로 연장·FA 한도가 생기게 동료 연봉을 낮춘다
  for (const id of w.forty[w.me.teamId]) if (id !== me) w.status[id].contract = { salaryK: MIN_SALARY_K, yearsLeft: 1 }
  return { w, t: w.me.teamId }
}
const contract = (w: World) => w.status[w.me.playerId].contract

describe('에이전트 위임', () => {
  it('합의해도 계약하지 않고 final, 수락하면 그 조건으로 계약', async () => {
    const { w, t } = setup()
    requestExtension(w)
    await delegate(w, t, ruleDecisions)
    const talk = w.me.talks[0], { lo, hi } = marketEstimate(w)
    expect(talk.history[0].terms.salaryK).toBe(Math.round((lo + hi) / 2 * AGENT_ASK[0]))
    expect(talk.state).toBe('final')
    expect(contract(w)).toEqual({ salaryK: 1000, yearsLeft: 1 })
    await expect(offerTerms(w, t, talk.terms, ruleDecisions)).rejects.toThrow()
    await expect(delegate(w, t, ruleDecisions)).rejects.toThrow()
    const { terms } = talk
    acceptTalk(w, t)
    expect(contract(w)).toEqual({ salaryK: terms.salaryK, yearsLeft: terms.years + 1 })
  })
  it('결렬되면 failed, 계약 불변', async () => {
    const { w, t } = setup()
    requestExtension(w)
    for (const id of w.forty[t]) w.status[id].contract = { salaryK: id === w.me.playerId ? 1000 : 100_000, yearsLeft: 1 } // 팀이 현재 연봉밖에 못 준다
    await delegate(w, t, ruleDecisions)
    expect(w.me.talks[0].state).toBe('failed')
    expect(contract(w)).toEqual({ salaryK: 1000, yearsLeft: 1 })
  })
  it('조정: final을 거절하면 기준액 청문회', async () => {
    const { w, t } = setup()
    openArbitration(w)
    await delegate(w, t, ruleDecisions)
    expect(w.me.talks[0].state).toBe('final')
    expect(contract(w)).toEqual({ salaryK: 1000, yearsLeft: 1 })
    const fair = arbFair(w)
    rejectTalk(w, t)
    expect(contract(w)).toEqual({ salaryK: fair, yearsLeft: 1 })
  })
  it('조정 final을 두고 마감이 오면 기준액 청문회', async () => {
    const { w, t } = setup()
    openArbitration(w)
    await delegate(w, t, ruleDecisions)
    const fair = arbFair(w)
    closeTalks(w, 3)
    expect(contract(w)).toEqual({ salaryK: fair, yearsLeft: 1 })
  })
  it('FA: final에서 signWith로 계약', async () => {
    const { w, t } = setup()
    w.me.freeAgent = true
    openTalk(w, 'fa', t, 3)
    await delegate(w, t, ruleDecisions)
    const { state, terms } = w.me.talks[0]
    expect(state).toBe('final')
    expect(contract(w)).toEqual({ salaryK: 1000, yearsLeft: 1 })
    signWith(w, t)
    expect(contract(w)).toEqual({ salaryK: terms.salaryK, yearsLeft: terms.years })
  })
})
