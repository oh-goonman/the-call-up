import { describe, expect, it } from 'vitest'
import { stepDay } from '../../src/career/career'
import { respondChoice } from '../../src/career/choices'
import { ruleDecisions } from '../../src/career/decisions'
import { sign } from '../../src/career/negotiation'
import { openFreeAgency, signWith } from '../../src/career/my-contract'
import { advanceWeek, changeAgent, moveMe } from '../../src/career/offseason'
import { removeFromForty, rosterProblems } from '../../src/career/roster'
import { MINOR_SALARY_K, SERVICE_DAYS_PER_YEAR } from '../../src/career/rules'
import { clubKey, type Contract, type World } from '../../src/career/world'
import { newWorld } from './fixtures'

const rate = (w: World, id: string, v: number) => {
  const p = w.players[id]
  for (const r of [p.bat, p.pitch ?? {}] as Record<string, number>[]) for (const k of Object.keys(r)) r[k] = v
}
const MINOR: Contract = { salaryK: MINOR_SALARY_K, yearsLeft: 1, minor: true }
function setup(contract: Contract = { ...MINOR }, years = 6, rating = 40) {
  const w = newWorld(), id = w.me.playerId
  rate(w, id, rating)
  moveMe(w, 'AAA')
  removeFromForty(w, w.me.teamId, id)
  w.status[id].mlbDays = years * SERVICE_DAYS_PER_YEAR
  w.status[id].contract = contract
  return { w, id }
}

describe('마이너 계약 옵트아웃', () => {
  it('각 날짜에 선택지, MLB면 없음', async () => {
    // 3월 27일: 시즌 시작
    const start = setup()
    start.w.phase = 'offseason'; start.w.offseasonWeek = 5
    const events = await advanceWeek(start.w, ruleDecisions)
    expect(start.w.me.choice).toEqual({ kind: 'minorOptout' })
    expect(events.some(e => e.kind === 'consent')).toBe(true)
    // 5월 1일(35일째), 6월 1일(66일째)
    for (const day of [35, 66]) {
      const { w } = setup()
      w.dayIndex = day - 1
      const r = await stepDay(w, { kind: 'rest' }, ruleDecisions, { fast: true })
      expect(w.me.choice).toEqual({ kind: 'minorOptout' })
      expect(r.events.some(e => e.kind === 'consent')).toBe(true)
    }
    const other = setup()
    other.w.dayIndex = 20
    await stepDay(other.w, { kind: 'rest' }, ruleDecisions, { fast: true })
    expect(other.w.me.choice).toBeNull()
    for (const s of [setup({ ...MINOR }, 5), setup({ salaryK: 1000, yearsLeft: 1 })]) {
      s.w.dayIndex = 34
      await stepDay(s.w, { kind: 'rest' }, ruleDecisions, { fast: true })
      expect(s.w.me.choice).toBeNull()
    }
    const mlb = setup()
    moveMe(mlb.w, 'MLB')
    mlb.w.status[mlb.id].contract = { ...MINOR }
    mlb.w.dayIndex = 34
    await stepDay(mlb.w, { kind: 'rest' }, ruleDecisions, { fast: true })
    expect(mlb.w.me.choice).toBeNull()
  })
  it('행사하면 FA, 안 하면 남는다', () => {
    const a = setup({ ...MINOR }, 6, 70)
    a.w.me.choice = { kind: 'minorOptout' }
    respondChoice(a.w, true)
    expect(a.w.me.freeAgent).toBe(true)
    expect(a.w.me.talks.some(t => t.kind === 'fa')).toBe(true)
    const b = setup()
    b.w.me.choice = { kind: 'minorOptout' }
    respondChoice(b.w, false)
    expect(b.w.me.freeAgent).toBe(false)
    expect(b.w.status[b.id].contract).toEqual(MINOR)
  })
  it('MLB 승격이나 정규시즌 종료로 선택이 사라진다', async () => {
    const a = setup()
    a.w.me.choice = { kind: 'minorOptout' }
    moveMe(a.w, 'MLB')
    expect(a.w.me.choice).toBeNull()
    const b = setup()
    b.w.me.choice = { kind: 'minorOptout' }
    b.w.dayIndex = b.w.schedule.length - 1
    await stepDay(b.w, { kind: 'rest' }, ruleDecisions, { fast: true })
    expect(b.w.phase).toBe('postseason')
    expect(b.w.me.choice).toBeNull()
  })
})

describe('에이전트 교체', () => {
  it('시즌 중·은퇴 뒤·열린 협상 거부, 비시즌 교체', () => {
    const w = newWorld(), before = w.me.agent
    expect(changeAgent(w, 2).ok).toBe(false)
    expect(w.me.agent).toEqual(before)
    w.phase = 'offseason'
    expect(changeAgent(w, 2)).toEqual({ ok: true })
    expect(w.me.agent.feePct).toBe(6)
    w.me.talks = [{ kind: 'extension', teamId: w.me.teamId, round: 0, state: 'open', terms: { years: 1, salaryK: 1000 }, history: [], deadlineWeek: 5 }]
    expect(changeAgent(w, 0).ok).toBe(false)
    w.me.talks[0].state = 'agreed'
    expect(changeAgent(w, 0).ok).toBe(true)
    w.me.retired = true
    expect(changeAgent(w, 1).ok).toBe(false)
  })
})

describe('이전 리뷰 수정', () => {
  it('비시즌 1주차의 옵트아웃·옵션이 방금 생긴 outright 선택을 덮지 않는다', async () => {
    const option = { by: 'player' as const, salaryK: 100_000 }
    for (const contract of [{ salaryK: 2000, yearsLeft: 4, optOutAt: 3 }, { salaryK: 2000, yearsLeft: 1, option }]) {
      const { w, id } = setup({ ...contract }, 4, 20)
      w.phase = 'offseason'; w.offseasonWeek = 1
      w.waivers.push({ id, teamId: w.me.teamId, sinceDay: 0 })
      await advanceWeek(w, ruleDecisions)
      expect(w.me.choice).toEqual({ kind: 'outright' })
      if ('option' in contract) expect(w.status[id].contract).toEqual({ salaryK: 100_000, yearsLeft: 1 })
    }
  })
  it('시즌 중 서명은 웨이버 대기 선수와 맞바꾸지 않는다', () => {
    const { w } = setup({ salaryK: 2000, yearsLeft: 1 }, 6, 70)
    w.me.freeAgent = true
    openFreeAgency(w)
    const team = w.me.talks.find(t => t.teamId !== w.me.teamId)!.teamId
    const waived = w.clubs[clubKey(team, w.me.level)].find(x => w.players[x].position === 'SS')!
    rate(w, waived, 1)
    removeFromForty(w, team, waived)
    w.waivers.push({ id: waived, teamId: team, sinceDay: 0 })
    signWith(w, team)
    expect(w.clubs[clubKey(team, w.me.level)]).toContain(waived)
    expect(rosterProblems(w)).toEqual([])
  })
})

describe('남은 거부 선택', () => {
  it('새 계약에 서명하면 outright·minorOptout 선택이 사라진다', () => {
    for (const kind of ['outright', 'minorOptout'] as const) {
      const { w, id } = setup()
      w.me.choice = { kind }
      sign(w, { kind: 'extension', teamId: w.me.teamId, round: 0, state: 'open', terms: { years: 2, salaryK: 1000 }, history: [], deadlineWeek: null }, { years: 2, salaryK: 1000 }, '연장 계약')
      expect(w.me.choice).toBeNull()
      respondChoice(w, true)
      expect(w.me.freeAgent).toBe(false)
      expect(w.status[id].contract!.yearsLeft).toBe(3)
    }
  })
  it('정규시즌 마지막 날 웨이버 정산으로 생긴 outright 선택은 계속 답할 수 있다', async () => {
    const { w, id } = setup({ salaryK: 2000, yearsLeft: 3 }, 4, 20)
    w.dayIndex = w.schedule.length - 1
    w.waivers.push({ id, teamId: w.me.teamId, sinceDay: 0 })
    await stepDay(w, { kind: 'rest' }, ruleDecisions, { fast: true })
    expect(w.phase).toBe('postseason')
    expect(w.me.choice).toEqual({ kind: 'outright' })
    respondChoice(w, true)
    expect(w.me.freeAgent).toBe(true)
  })
  it('5주차에 생긴 outright 선택은 다음 시즌 첫날에도 답할 수 있고, 이전 선택은 5주차에 기본값', async () => {
    const fresh = setup({ salaryK: 2000, yearsLeft: 3 }, 4, 20)
    fresh.w.phase = 'offseason'; fresh.w.offseasonWeek = 5
    fresh.w.waivers.push({ id: fresh.id, teamId: fresh.w.me.teamId, sinceDay: 0 })
    await advanceWeek(fresh.w, ruleDecisions)
    expect([fresh.w.phase, fresh.w.me.choice]).toEqual(['season', { kind: 'outright' }])
    respondChoice(fresh.w, true)
    expect(fresh.w.me.freeAgent).toBe(true)
    const old = setup({ salaryK: 2000, yearsLeft: 3 }, 4, 20)
    old.w.phase = 'offseason'; old.w.offseasonWeek = 5; old.w.me.choice = { kind: 'outright' }
    await advanceWeek(old.w, ruleDecisions)
    expect([old.w.phase, old.w.me.choice]).toEqual(['season', null])
  })
  it('1주차에 강제 은퇴하면 남은 선택이 없다', async () => {
    const { w, id } = setup({ salaryK: 2000, yearsLeft: 3 }, 4, 20)
    w.phase = 'offseason'; w.offseasonWeek = 1; w.players[id].age = 44
    w.waivers.push({ id, teamId: w.me.teamId, sinceDay: 0 })
    await advanceWeek(w, ruleDecisions)
    expect([w.me.retired, w.me.choice]).toEqual([true, null])
  })
})
