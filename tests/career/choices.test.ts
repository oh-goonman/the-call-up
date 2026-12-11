import { describe, expect, it } from 'vitest'
import { defaultChoice, respondChoice } from '../../src/career/choices'
import { settleContracts } from '../../src/career/contracts'
import { ruleDecisions } from '../../src/career/decisions'
import { marketValue } from '../../src/career/market'
import { advanceWeek, requestRetire } from '../../src/career/offseason'
import { addToForty, removeFromForty, rosterProblems } from '../../src/career/roster'
import { MIN_SALARY_K, SERVICE_DAYS_PER_YEAR } from '../../src/career/rules'
import { clubOf, type Contract } from '../../src/career/world'
import { newWorld } from './fixtures'

const HIGH = 100_000
function setup(contract: Partial<Contract>, years = 7) {
  const w = newWorld(), me = w.me.playerId, p = w.players[me]
  for (const r of [p.bat, p.pitch ?? {}] as Record<string, number>[]) for (const k of Object.keys(r)) r[k] = 70
  addToForty(w, clubOf(w, me).split(':')[0], me)
  w.status[me].mlbDays = years * SERVICE_DAYS_PER_YEAR
  w.status[me].contract = { salaryK: 1000, yearsLeft: 1, ...contract }
  w.phase = 'offseason'; w.offseasonWeek = 1
  const c = () => w.status[me].contract
  return { w, me, c }
}

describe('옵션·옵트아웃', () => {
  it('구단 옵션: 시장 가치가 높으면 1년 연장, 낮으면 만료 처리', () => {
    const a = setup({ option: { by: 'club', salaryK: MIN_SALARY_K } })
    settleContracts(a.w)
    expect(a.c()).toEqual({ salaryK: MIN_SALARY_K, yearsLeft: 1 })
    expect(a.w.me.choice).toBeNull(); expect(a.w.me.freeAgent).toBe(false)
    const b = setup({ option: { by: 'club', salaryK: HIGH } })
    settleContracts(b.w)
    expect(b.c()).toEqual({ salaryK: 1000, yearsLeft: 1 })
    expect(b.w.me.freeAgent).toBe(true)
  })
  it('선수 옵션: 행사하면 옵션 연봉 1년, 거절하면 서비스 6년은 FA / 4년은 조정', () => {
    const option = { by: 'player' as const, salaryK: 2000 }
    const a = setup({ option })
    settleContracts(a.w)
    expect(a.w.me.choice).toEqual({ kind: 'option' })
    expect(a.c()).toEqual({ salaryK: 1000, yearsLeft: 1, option })
    respondChoice(a.w, true)
    expect(a.c()).toEqual({ salaryK: 2000, yearsLeft: 1 }); expect(a.w.me.choice).toBeNull()
    const b = setup({ option }, 7)
    settleContracts(b.w); respondChoice(b.w, false)
    expect(b.w.me.freeAgent).toBe(true); expect(b.c()).toEqual({ salaryK: 1000, yearsLeft: 1 })
    const d = setup({ option }, 4)
    settleContracts(d.w); respondChoice(d.w, false)
    expect(d.w.me.freeAgent).toBe(false)
    expect(d.w.me.talks.map(t => t.kind)).toEqual(['arbitration'])
    expect(d.c()).toEqual({ salaryK: 1000, yearsLeft: 1 })
  })
  it('상호 옵션: 구단이 원하지 않으면 선택지가 없다', () => {
    const a = setup({ option: { by: 'mutual', salaryK: HIGH } })
    settleContracts(a.w)
    expect(a.w.me.choice).toEqual({ kind: 'qo' }); expect(a.w.me.freeAgent).toBe(true) // 옵션 대신 퀄리파잉 오퍼
    const b = setup({ option: { by: 'mutual', salaryK: MIN_SALARY_K } })
    settleContracts(b.w)
    expect(b.w.me.choice).toEqual({ kind: 'option' })
  })
  it('옵트아웃: 2년 뒤에만 선택지, 행사하면 FA, 안 하면 남은 계약 유지', () => {
    const run = () => {
      const s = setup({ yearsLeft: 5, optOutAt: 3, noTrade: true })
      settleContracts(s.w)
      expect(s.w.me.choice).toBeNull()
      settleContracts(s.w)
      expect(s.w.me.choice).toEqual({ kind: 'optout' })
      return s
    }
    const a = run()
    respondChoice(a.w, true)
    expect(a.w.me.freeAgent).toBe(true); expect(a.c()).toEqual({ salaryK: 1000, yearsLeft: 1 })
    const b = run()
    respondChoice(b.w, false)
    expect(b.w.me.freeAgent).toBe(false)
    expect(b.c()).toEqual({ salaryK: 1000, yearsLeft: 3, optOutAt: 3, noTrade: true })
    settleContracts(b.w)
    expect(b.w.me.choice).toBeNull()
  })
  it('아무것도 안 하면 2주차에 기본값, 5주차까지 진행되어 다음 시즌이 열린다', async () => {
    for (const salaryK of [MIN_SALARY_K, HIGH]) {
      const { w, c } = setup({ option: { by: 'player', salaryK } })
      const exercise = salaryK >= marketValue(w, w.me.playerId)
      const events = await advanceWeek(w, ruleDecisions)
      expect(events.some(e => e.kind === 'offer' && e.text.includes('옵션'))).toBe(true)
      expect(w.me.choice).toEqual({ kind: 'option' })
      await advanceWeek(w, ruleDecisions)
      expect(w.me.choice).toBeNull()
      if (exercise) expect(c()).toEqual({ salaryK, yearsLeft: 1 })
      else expect(w.me.freeAgent).toBe(true)
      while (w.phase === 'offseason' && !w.me.retired) await advanceWeek(w, ruleDecisions)
      expect(w.phase).toBe('season')
      expect(w.me.choice).toBeNull()
      expect(c()!.yearsLeft).toBeGreaterThanOrEqual(1)
    }
  })
  it('선택이 끝나면 소식이 남는다(답해도, 기본값이어도)', () => {
    const a = setup({ option: { by: 'player', salaryK: 2000 } })
    settleContracts(a.w); respondChoice(a.w, true)
    expect(a.w.news.at(-1)!.text).toContain('옵션을 행사했습니다')
    for (const [kind, word] of [['optout', '옵트아웃'], ['outright', '아웃라이트'], ['minorOptout', '마이너 계약']] as const) {
      const b = setup({})
      b.w.me.choice = { kind }; defaultChoice(b.w)
      expect(b.w.news.at(-1)!.text).toContain(word)
    }
  })
  it('2주차 기본값이 옵션을 거절해 조정이 열리면 알린다', async () => {
    const { w } = setup({ option: { by: 'player', salaryK: MIN_SALARY_K } }, 4)
    await advanceWeek(w, ruleDecisions)
    const events = await advanceWeek(w, ruleDecisions)
    expect(w.me.talks.map(t => t.kind)).toEqual(['arbitration'])
    expect(events.some(e => e.kind === 'offer' && e.text.includes('연봉 조정'))).toBe(true)
  })
  it('은퇴를 선언하면 선택지가 사라진다', () => {
    const { w } = setup({ option: { by: 'player', salaryK: 2000 } })
    settleContracts(w); requestRetire(w)
    expect(w.me.choice).toBeNull()
  })
  it('40인 밖 서비스 6년 만료는 FA', async () => {
    const out = (years: number, minor?: boolean) => {
      const s = setup(minor ? { minor } : {}, years)
      const team = s.w.me.teamId
      if (s.w.me.level === 'MLB') throw new Error('fixture: 마이너 선수가 필요')
      removeFromForty(s.w, team, s.me)
      return s
    }
    for (const s of [out(6), out(1, true)]) {
      settleContracts(s.w)
      expect(s.w.me.freeAgent).toBe(true)
      expect(s.c()).toEqual({ salaryK: 1000, yearsLeft: 1 })
      s.w.offseasonWeek = 2
      while (s.w.phase === 'offseason' && !s.w.me.retired) await advanceWeek(s.w, ruleDecisions)
      if (!s.w.me.retired) { expect(s.w.phase).toBe('season'); expect(rosterProblems(s.w)).toEqual([]) }
    }
    const k = out(4)
    settleContracts(k.w)
    expect(k.w.me.freeAgent).toBe(false)
    expect(k.c()).toEqual({ salaryK: 1000, yearsLeft: 1 })
    expect(k.w.me.talks).toEqual([])
  })
})
