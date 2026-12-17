import { describe, expect, it, vi } from 'vitest'
import { settleContracts } from '../../src/career/contracts'
import { ruleDecisions } from '../../src/career/decisions'
import { isFreeAgent, offerExtension, openFreeAgency, signWith, withdrawOffers } from '../../src/career/my-contract'
import { offerTerms } from '../../src/career/negotiation'
import { requestRetire } from '../../src/career/offseason'
import { addToForty, rosterProblems } from '../../src/career/roster'
import { FA_OFFERS_MAX, MIN_SALARY_K, SERVICE_DAYS_PER_YEAR } from '../../src/career/rules'
import { canTradeMe } from '../../src/career/trade'
import { clubKey, clubOf, type World } from '../../src/career/world'
import { npcOf } from '../../src/npc/state'
import { newWorld, nextWeek } from './fixtures'

// 마지막 AI FA 라운드가 모든 구단의 예산을 다 써 버리는 상황을 끼워 넣을 수 있게 감싼다
const afterFinalRound = vi.hoisted(() => ({ run: null as null | ((w: any) => void) }))
vi.mock('../../src/career/gm-ai', async original => {
  const real = await original<typeof import('../../src/career/gm-ai')>()
  return {
    ...real,
    runFreeAgency: (w: World, opts?: { final?: boolean }) => {
      const r = real.runFreeAgency(w, opts)
      if (opts?.final) afterFinalRound.run?.(w)
      return r
    },
  }
})

function setup(rating = 70, seed?: number) {
  const w = seed === undefined ? newWorld() : newWorld(seed), me = w.me.playerId, p = w.players[me]
  for (const r of [p.bat, p.pitch ?? {}] as Record<string, number>[]) for (const k of Object.keys(r)) r[k] = rating
  addToForty(w, clubOf(w, me).split(':')[0], me)
  w.status[me].mlbDays = 7 * SERVICE_DAYS_PER_YEAR
  w.status[me].contract = { salaryK: 1000, yearsLeft: 1 }
  return { w, me, t: w.me.teamId }
}
/** 만료 정산까지 마친 FA, 비시즌 week 주차. */
function freeAgent(week = 3, rating = 70) {
  const s = setup(rating)
  s.w.phase = 'offseason'; s.w.offseasonWeek = week
  settleContracts(s.w)
  return s
}
const faTalks = (w: World) => w.me.talks.filter(t => t.kind === 'fa')
const toSeason = async (w: World) => { for (let i = 0; i < 21 && w.phase === 'offseason' && !w.me.retired; i++) await nextWeek(w, ruleDecisions) }

describe('FA', () => {
  it('서비스 7년 만료: FA, 기존 연봉 1년, 팀 그대로, 트레이드 불가', () => {
    const { w, t } = freeAgent()
    expect(isFreeAgent(w)).toBe(true)
    expect(w.status[w.me.playerId].contract).toEqual({ salaryK: 1000, yearsLeft: 1 })
    expect(w.me.teamId).toBe(t)
    expect(canTradeMe(w)).toBe(false)
    expect(offerExtension(w)).toBeNull()
  })
  it('2주차 뒤 제안은 FA_OFFERS_MAX개 이하, 마감 6 또는 9', async () => {
    const { w } = freeAgent(2)
    const events = await nextWeek(w, ruleDecisions)
    expect(events.map(e => e.kind)).toContain('offer')
    expect(faTalks(w).length).toBeGreaterThan(0)
    expect(faTalks(w).length).toBeLessThanOrEqual(FA_OFFERS_MAX)
    for (const t of faTalks(w)) {
      expect(t.terms.salaryK).toBeGreaterThanOrEqual(MIN_SALARY_K)
      expect([6, 9]).toContain(t.deadlineWeek)
    }
  })
  it('다른 팀과 계약: 팀·40인 이동, 상대는 옛 팀, 명단 정상', () => {
    for (const level of ['MLB', 'AAA'] as const) {
      const { w, me, t } = freeAgent()
      if (level === 'AAA') {
        const from = w.clubs[clubOf(w, me)], to = w.clubs[clubKey(t, w.me.level === 'AAA' ? 'MLB' : 'AAA')]
        if (w.me.level !== 'AAA') { const x = to.find(id => w.players[id].position === w.players[me].position)!; from[from.indexOf(me)] = x; to[to.indexOf(x)] = me; w.me.level = 'AAA'; addToForty(w, t, x) }
      }
      openFreeAgency(w)
      const talk = faTalks(w).find(x => x.teamId !== t)!
      const before = new Set(w.clubs[clubKey(talk.teamId, w.me.level)]), problems = rosterProblems(w)
      signWith(w, talk.teamId)
      expect(w.me.teamId).toBe(talk.teamId)
      expect(clubOf(w, me)).toBe(clubKey(talk.teamId, w.me.level))
      expect(w.forty[talk.teamId]).toContain(me)
      expect(w.forty[t]).not.toContain(me)
      const gone = [...before].filter(id => !w.clubs[clubKey(talk.teamId, w.me.level)].includes(id))
      expect(gone).toHaveLength(1)
      expect(clubOf(w, gone[0])).toBe(clubKey(t, w.me.level))
      expect(rosterProblems(w)).toEqual(problems)
      expect(w.status[me].contract).toEqual({ salaryK: talk.terms.salaryK, yearsLeft: talk.terms.years })
      expect(npcOf(w, 'front')).toBe(npcOf(w, 'front', talk.teamId))
      expect(isFreeAgent(w)).toBe(false)
      expect(faTalks(w)).toEqual([talk])
      expect(() => signWith(w, talk.teamId)).toThrow()
    }
  })
  it('같은 팀과 다시 계약해도 룰5 표시는 지워진다', () => {
    const { w, me, t } = freeAgent()
    w.status[me].rule5 = { from: 'NYY' }
    openFreeAgency(w)
    const own = faTalks(w)[0]; own.teamId = t
    signWith(w, own.teamId)
    expect(w.status[me].rule5).toBeUndefined()
  })

  it('새 팀의 내 레벨에 내 포지션이 없으면, 포지션에 다른 선수가 있는 최저 overall 야수와 맞바꾼다', () => {
    const { w, me, t } = freeAgent()
    const to = openFreeAgency(w).find(x => x.teamId !== t)!.teamId
    const club = w.clubs[clubKey(to, w.me.level)], pos = w.players[me].position
    for (const id of club) if (w.players[id].position === pos) w.players[id].position = pos === '1B' ? '2B' : '1B'
    const hitters = club.filter(id => w.players[id].position !== 'P')
    const count = (id: string) => hitters.filter(x => w.players[x].position === w.players[id].position).length
    const rate = (id: string, v: number) => { const b = w.players[id].bat as Record<string, number>; for (const k of Object.keys(b)) b[k] = v }
    for (const id of hitters) rate(id, 60)
    // 가장 약한 야수는 그 포지션의 유일한 선수라 뒤로 밀린다
    const lone = hitters[hitters.length - 1]
    w.players[lone].position = 'DH'
    for (const id of hitters) if (id !== lone && w.players[id].position === 'DH') w.players[id].position = 'LF'
    rate(lone, 20)
    const expected = hitters.filter(id => id !== lone && count(id) > 1).pop()!
    expect(expected).not.toBe(hitters[0])
    rate(expected, 30)
    signWith(w, to)
    expect(clubOf(w, me)).toBe(clubKey(to, w.me.level))
    expect(clubOf(w, expected)).toBe(clubKey(t, w.me.level))
  })
  it('마지막 주까지 FA면 남은 제안 중 연봉이 가장 높은 팀과 계약', async () => {
    const { w } = freeAgent(19)
    const offers = openFreeAgency(w)
    // 마감 전이고 철회되지 않는 제안으로 만든다. 최고 연봉은 첫 번째가 아니다
    offers.forEach((x, i) => { x.deadlineWeek = 20; x.state = 'final'; x.terms = { years: 1, salaryK: MIN_SALARY_K + (i === 1 ? 100 : i) } })
    await nextWeek(w, ruleDecisions)
    expect(w.me.teamId).toBe(offers[1].teamId)
    expect(w.status[w.me.playerId].contract!.salaryK).toBe(MIN_SALARY_K + 100)
  })
  it('요구에 합의하면 final, signWith로 그 조건에 계약', async () => {
    const { w } = freeAgent()
    const talk = openFreeAgency(w)[0]
    const demand = { salaryK: MIN_SALARY_K, years: 1 }
    expect(await offerTerms(w, talk.teamId, demand, ruleDecisions)).toBe('agreed')
    expect(isFreeAgent(w)).toBe(true)
    signWith(w, talk.teamId)
    expect(w.status[w.me.playerId].contract).toEqual({ salaryK: MIN_SALARY_K, yearsLeft: 1 })
  })
  it('아무것도 안 해도 시즌이 시작되고 계약되어 있다', async () => {
    for (const seed of [1, 2, 3]) {
      const { w } = setup(70, seed)
      w.phase = 'offseason'; w.offseasonWeek = 0
      await toSeason(w)
      expect(w.phase).toBe('season')
      expect(w.me.freeAgent).toBe(false)
      expect(w.me.talks).toEqual([])
      expect(w.status[w.me.playerId].contract!.salaryK).toBeGreaterThanOrEqual(MIN_SALARY_K)
      expect(w.forty[w.me.teamId]).toContain(w.me.playerId)
    }
  }, 300_000) // 시즌 3번을 돌려 전체 실행 때는 느리다
  it('제안을 방치해도 AI의 마지막 FA 라운드보다 먼저 계약한다', async () => {
    const { w, me } = freeAgent(2)
    await nextWeek(w, ruleDecisions)
    expect(faTalks(w).length).toBeGreaterThan(0)
    afterFinalRound.run = x => { for (const f of Object.values(x.forty) as string[][]) for (const id of f) if (id !== me) x.status[id].contract = { salaryK: 100_000, yearsLeft: 1 } }
    try { await toSeason(w) } finally { afterFinalRound.run = null }
    expect(w.me.retired).toBe(false)
    expect(w.phase).toBe('season')
  })
  it('1월까지 FA면 새 제안과 경고를 내고, 마지막 주에 서명할 수 있다', async () => {
    const { w } = freeAgent(2)
    while (w.offseasonWeek < 11) await nextWeek(w, ruleDecisions)
    expect(w.offseasonWeek).toBe(11)
    const offers = faTalks(w).filter(t => t.state === 'open')
    expect(offers.length).toBeGreaterThan(0)
    expect(offers.every(t => t.deadlineWeek === 19)).toBe(true)
    expect(w.news.map(n => n.text).join()).toContain('마지막 FA 제안')
    signWith(w, offers[0].teamId)
    expect(isFreeAgent(w)).toBe(false)
  })
  it('마지막 주를 그냥 넘기면 그 제안 중 연봉이 가장 높은 팀과 계약', async () => {
    const { w, me } = freeAgent(10)
    await nextWeek(w, ruleDecisions)
    const offers = faTalks(w)
    offers.forEach((x, i) => { x.terms = { years: 1, salaryK: MIN_SALARY_K + (i === 1 ? 100 : i) } })
    w.offseasonWeek = 19
    const events = await nextWeek(w, ruleDecisions)
    expect(events.map(e => e.text)).not.toContain('계약 제안이 만료되었습니다')
    expect(w.me.teamId).toBe(offers[1].teamId)
    expect(w.status[me].contract!.salaryK).toBe(MIN_SALARY_K + 100)
  })
  it('1월에 관심 있는 구단이 없으면 멈추는 경고를 낸다', async () => {
    const { w } = freeAgent(10, 20)
    const events = await nextWeek(w, ruleDecisions)
    expect(faTalks(w)).toEqual([])
    const warn = events.find(e => e.kind === 'offer' && e.text.includes('선수 생활이 끝날 수'))
    expect(warn).toBeDefined()
    expect(w.news.map(n => n.text)).toContain(warn!.text)
  })
  it('부르는 팀이 없으면 은퇴', async () => {
    const { w } = freeAgent(19, 20)
    w.players[w.me.playerId].age = 36
    const events = await nextWeek(w, ruleDecisions)
    expect(events.map(e => e.kind)).toContain('retired')
    expect(w.me.retired).toBe(true)
    expect(w.me.freeAgent).toBe(false)
    expect(w.me.talks).toEqual([])
    expect(w.phase).toBe('offseason')
  })
  it('은퇴를 선언하면 FA 상태가 풀린다', () => {
    const { w } = freeAgent()
    requestRetire(w)
    expect(w.me.freeAgent).toBe(false)
  })
  it('withdrawOffers: 내 포지션을 영입한 팀의 open 제안만 사라진다', () => {
    const { w, me } = freeAgent()
    const [a, b, c] = openFreeAgency(w).map(t => t.teamId)
    const pos = w.players[me].position
    const find = (same: boolean) => Object.values(w.players).find(p => p.id !== me && (p.position === pos) === same)!.id
    c && (faTalks(w).find(t => t.teamId === c)!.state = 'final')
    withdrawOffers(w, [{ teamId: a, id: find(true) }, { teamId: b, id: find(false) }, { teamId: c, id: find(true) }])
    const left = faTalks(w).map(t => t.teamId)
    expect(left).not.toContain(a)
    expect(left).toContain(b)
    expect(left).toContain(c)
  })
})
