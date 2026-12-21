import { describe, expect, it } from 'vitest'
import { respondChoice } from '../../src/career/choices'
import { settleContracts } from '../../src/career/contracts'
import { ruleDecisions } from '../../src/career/decisions'
import { cbtTax, effectiveBudget, payroll } from '../../src/career/market'
import { openFreeAgency, signWith } from '../../src/career/my-contract'
import { addToForty, rosterProblems } from '../../src/career/roster'
import { SERVICE_DAYS_PER_YEAR } from '../../src/career/rules'
import { clubOf } from '../../src/career/world'
import { TEAMS } from '../../src/data/teams'
import { payrollRows } from '../../src/ui/format'
import { newWorld, nextWeek } from './fixtures'

/** 서비스 7년 만료를 앞둔 내 선수. 40인 연봉이 전부 `salaryK`라 qoK = salaryK. */
function setup(salaryK = 1000) {
  const w = newWorld(), me = w.me.playerId, p = w.players[me]
  for (const r of [p.bat, p.pitch ?? {}] as Record<string, number>[]) for (const k of Object.keys(r)) r[k] = 70
  addToForty(w, clubOf(w, me).split(':')[0], me)
  for (const t of TEAMS) for (const id of w.forty[t.id]) w.status[id].contract = { salaryK, yearsLeft: 5 }
  w.status[me].mlbDays = 7 * SERVICE_DAYS_PER_YEAR
  w.status[me].contract = { salaryK, yearsLeft: 1 }
  w.phase = 'offseason'; w.offseasonWeek = 1
  return { w, me, t: w.me.teamId }
}

describe('내 퀄리파잉 오퍼', () => {
  it('1주차 정산으로 FA가 되면 선택지와 알림이 온다', async () => {
    const { w, me } = setup()
    const events = await nextWeek(w, ruleDecisions)
    expect(w.me.choice).toEqual({ kind: 'qo' })
    expect(w.status[me].qoUsed).toBe(true)
    expect(events).toContainEqual({ kind: 'offer', text: '구단이 퀄리파잉 오퍼를 제시했습니다. 다음 주까지 답하지 않으면 거절합니다' })
  })
  it('정산 전부터 FA, 이미 받은 선수, 시장 가치 미달에게는 없다', () => {
    const free = setup(); free.w.me.freeAgent = true
    const used = setup(); used.w.status[used.me].qoUsed = true
    const cheap = setup(100_000)
    for (const { w, me } of [free, used, cheap]) {
      settleContracts(w)
      expect(w.me.choice).toBeNull()
      expect(w.status[me].qoFrom).toBeUndefined()
    }
  })
  it('수락: 1년 qoK로 팀에 남는다', () => {
    const { w, me, t } = setup()
    settleContracts(w)
    respondChoice(w, true)
    expect(w.me.freeAgent).toBe(false)
    expect(w.status[me].contract).toEqual({ salaryK: w.qoK, yearsLeft: 1 })
    expect(w.status[me].qoFrom).toBeUndefined()
    expect(w.me.teamId).toBe(t)
    expect(rosterProblems(w)).toEqual([])
  })
  it('거절: FA 유지, 다른 팀과 계약하면 comp 1장', () => {
    const { w, me, t } = setup()
    settleContracts(w)
    respondChoice(w, false)
    expect(w.me.freeAgent).toBe(true)
    expect(w.status[me].qoFrom).toBe(t)
    const talk = openFreeAgency(w).find(x => x.teamId !== t)!
    signWith(w, talk.teamId)
    expect(w.extraPicks).toEqual([expect.objectContaining({ teamId: t, kind: 'comp' })])
  })
  it('답하기 전에 서명하면 거절로 치고 선택지는 사라진다', () => {
    const { w, t } = setup()
    settleContracts(w)
    signWith(w, openFreeAgency(w).find(x => x.teamId !== t)!.teamId)
    expect(w.me.choice).toBeNull()
    expect(w.extraPicks).toEqual([expect.objectContaining({ teamId: t, kind: 'comp' })])
  })
  it('답 없이 2주차를 넘기면 거절이고 FA 제안이 열린다', async () => {
    const { w, me, t } = setup()
    await nextWeek(w, ruleDecisions)
    await nextWeek(w, ruleDecisions)
    expect(w.me.choice?.kind).not.toBe('qo')
    expect(w.me.freeAgent).toBe(true)
    expect(w.status[me].qoFrom).toBe(t)
    expect(w.me.talks.some(x => x.kind === 'fa')).toBe(true)
  })
})

it('payrollRows: tax를 담고 room = 예산 - 총액 - 사치세', () => {
  const { w } = setup(10_000) // 40인 x 10M$ > 사치세 기준
  const rows = payrollRows(w)
  expect(rows.some(r => r.tax > 0)).toBe(true)
  for (const r of rows) {
    expect(r.tax).toBe(cbtTax(w, r.teamId))
    expect(r.budget).toBe(effectiveBudget(w, r.teamId)) // 예산은 프런트 성향의 지출 의지를 곱한 값이다
    expect(r.room).toBe(r.budget - payroll(w, r.teamId) - r.tax)
  }
})
