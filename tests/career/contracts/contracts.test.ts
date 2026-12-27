import { describe, expect, it } from 'vitest'
import { settleContracts } from '../../../src/career/contracts'
import { marketValue } from '../../../src/career/market'
import { ARB_FACTOR, MIN_SALARY_K, SERVICE_DAYS_PER_YEAR } from '../../../src/career/rules'
import { addToForty, rosterProblems } from '../../../src/career/roster'
import { clubOf, clubKey, type World } from '../../../src/career/world'
import { TEAMS } from '../../../src/data/teams'
import { newWorld, nextWeek } from '../../support/career'

const other = (w: World, t: string, p: boolean, skip = 0) => w.clubs[clubKey(t, 'MLB')].filter(id => (w.players[id].position === 'P') === p && id !== w.me.playerId)[skip]
const setup = (w: World, id: string, years: number, salaryK: number, yearsLeft: number) => {
  w.status[id].mlbDays = years * SERVICE_DAYS_PER_YEAR
  w.status[id].contract = { salaryK, yearsLeft }
}
const snap = (w: World) => JSON.stringify([w.freeAgents, Object.values(w.status).map(s => s.contract)])

describe('settleContracts', () => {
  it('yearsLeft 3은 2가 되고 연봉 불변', () => {
    const w = newWorld(), id = other(w, 'NYY', true)
    setup(w, id, 1, 5000, 3)
    settleContracts(w)
    expect(w.status[id].contract).toEqual({ salaryK: 5000, yearsLeft: 2 })
  })
  it('서비스 1년 yearsLeft 1: 최저+40, 1년 갱신', () => {
    const w = newWorld(), id = other(w, 'NYY', true)
    setup(w, id, 1, 5000, 1)
    const r = settleContracts(w)
    expect(w.status[id].contract).toEqual({ salaryK: MIN_SALARY_K + 40, yearsLeft: 1 })
    expect(r.renewed).toContain(id)
  })
  it('계약 null인 40인 선수는 계약이 생긴다', () => {
    const w = newWorld(), id = other(w, 'NYY', false)
    w.status[id].contract = null
    settleContracts(w)
    expect(w.status[id].contract).not.toBeNull()
  })
  it('renewed는 만료되어 다시 계약한 선수만 센다(null 계약 채움·미만료 제외)', () => {
    const w = newWorld(), a = other(w, 'NYY', false), b = other(w, 'NYY', false, 1), c = other(w, 'NYY', false, 2)
    w.status[a].contract = null
    setup(w, b, 1, 5000, 3)
    setup(w, c, 1, 5000, 1)
    const r = settleContracts(w)
    expect(r.renewed).toContain(c); expect(r.renewed).not.toContain(a); expect(r.renewed).not.toContain(b)
  })
  it('은퇴한 내 선수는 계약 뉴스를 남기지 않는다', () => {
    const w = newWorld(), id = w.me.playerId
    addToForty(w, clubOf(w, id).split(':')[0], id)
    setup(w, id, 1, 5000, 1); w.me.retired = true
    settleContracts(w)
    expect(w.news.filter(x => x.text.includes(w.players[id].name))).toEqual([])
  })
  it('서비스 4년 AI: 조정, max(기존, round(시장*0.6))', () => {
    const w = newWorld(), id = other(w, 'NYY', false)
    setup(w, id, 4, 1000, 1)
    const mv = marketValue(w, id)
    const r = settleContracts(w)
    expect(r.arbitrated).toContain(id)
    expect(w.status[id].contract).toEqual({ salaryK: Math.max(1000, Math.round(mv * ARB_FACTOR[1])), yearsLeft: 1 })
  })
  it('시장 가치가 기존 연봉의 절반 미만이면 논텐더', () => {
    const w = newWorld(), id = other(w, 'NYY', false)
    setup(w, id, 4, marketValue(w, id) * 3, 1)
    const r = settleContracts(w)
    expect(r.nonTendered).toContain(id); expect(r.freeAgents).toContain(id)
    expect(w.freeAgents).toContain(id)
    expect(rosterProblems(w)).toEqual([])
  })
  it('서비스 7년 AI: 결정적, 재계약이면 시장가, 방출이면 풀', () => {
    const run = () => {
      const w = newWorld()
      for (let k = 0; k < 6; k++) setup(w, other(w, 'NYY', false, k), 7, 9000, 1)
      const r = settleContracts(w)
      return { w, r }
    }
    const a = run(), b = run()
    expect(snap(a.w)).toBe(snap(b.w))
    expect(a.r).toEqual(b.r)
    expect(a.r.renewed.length + a.r.freeAgents.length).toBeGreaterThanOrEqual(6)
    for (const id of a.r.freeAgents) expect(a.w.freeAgents).toContain(id)
    for (const id of a.r.renewed) if (a.w.status[id].contract!.yearsLeft >= 1) expect(a.w.status[id].contract!.salaryK).toBeGreaterThan(0)
    expect(rosterProblems(a.w)).toEqual([])
  })
  it('재계약 선수는 salaryK === marketValue', () => {
    const w = newWorld(), ids: string[] = []
    for (const t of TEAMS.slice(0, 10)) for (let k = 0; k < 3; k++) { const id = other(w, t.id, false, k); setup(w, id, 7, 9000, 1); ids.push(id) }
    const mv = Object.fromEntries(ids.map(id => [id, marketValue(w, id)]))
    const r = settleContracts(w)
    const re = ids.filter(id => !r.freeAgents.includes(id))
    expect(re.length).toBeGreaterThan(0); expect(r.freeAgents.length).toBeGreaterThan(0)
    for (const id of re) expect([mv[id], w.qoK]).toContain(w.status[id].contract!.salaryK) // 퀄리파잉 오퍼를 받아들인 선수는 qoK
  })
  it('내 선수: 40인 안에서 보호되고 계약만 갱신(IL·웨이버·마이너 포함)', () => {
    for (const where of ['minor', 'il', 'waiver']) for (const svc of [1, 4, 7]) {
      const w = newWorld(), id = w.me.playerId, tid = clubOf(w, id).split(':')[0]
      addToForty(w, tid, id)
      setup(w, id, svc, marketValue(w, id) * 5, 1)
      if (where === 'il') w.status[id].il = { sinceDay: 0, minDays: 20, long: false }
      if (where === 'waiver') w.waivers.push({ id } as never)
      const before = clubOf(w, id)
      const old = w.status[id].contract!.salaryK
      settleContracts(w)
      if (svc === 7) { expect(w.status[id].contract).toEqual({ salaryK: old, yearsLeft: 1 }); expect(w.me.freeAgent).toBe(true) }
      expect(w.freeAgents).not.toContain(id); expect(clubOf(w, id)).toBe(before)
      const c = w.status[id].contract!
      expect(c.salaryK).toBeGreaterThanOrEqual(MIN_SALARY_K); expect(c.yearsLeft).toBeGreaterThanOrEqual(1)
    }
  })
  it('40인 밖 선수는 그대로, 전체 실행 뒤 구조 유효', () => {
    const w = newWorld()
    const inForty = new Set(TEAMS.flatMap(t => w.forty[t.id]))
    const outside = Object.keys(w.players).filter(id => !inForty.has(id)).slice(0, 50)
    const before = outside.map(id => JSON.stringify(w.status[id].contract))
    settleContracts(w)
    expect(outside.filter(id => w.players[id]).map(id => JSON.stringify(w.status[id].contract))).toEqual(before)
    expect(rosterProblems(w)).toEqual([])
  })
  it('advanceWeek 1주차에 연결된다', async () => {
    const w = newWorld(), id = other(w, 'NYY', true)
    w.phase = 'offseason'; w.offseasonWeek = 1
    setup(w, id, 1, 5000, 5)
    await nextWeek(w, {} as never)
    if (w.players[id] && TEAMS.some(t => w.forty[t.id].includes(id))) expect(w.status[id].contract!.yearsLeft).toBe(4)
    else expect(w.status[id]?.contract ?? null).toBeNull()
  })
})
