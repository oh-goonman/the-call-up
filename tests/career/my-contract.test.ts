import { describe, expect, it } from 'vitest'
import { stepDay } from '../../src/career/career'
import { settleContracts } from '../../src/career/contracts'
import { ruleDecisions } from '../../src/career/decisions'
import { STOP_KINDS } from '../../src/career/events'
import { salaryOf } from '../../src/career/market'
import { closeTalks, delegate, offerExtension, openArbitration, openFreeAgency, rejectTalk, requestExtension, retarget } from '../../src/career/my-contract'
import { acceptTalk, arbFair, counterAt, offerTerms, openTalk, teamCap } from '../../src/career/negotiation'
import { requestRetire } from '../../src/career/offseason'
import { addToForty, rosterProblems } from '../../src/career/roster'
import { ARB_FILING, MIN_SALARY_K, SERVICE_DAYS_PER_YEAR } from '../../src/career/rules'
import { tradeMe } from '../../src/career/trade'
import { dfa, resolveWaivers } from '../../src/career/waivers'
import { clubKey, clubOf, type World } from '../../src/career/world'
import { newWorld, nextWeek } from './fixtures'

/** 40인에 든 MLB급 내 선수. */
function setup(years = 4, salaryK = 1000, yearsLeft = 1) {
  const w = newWorld(), me = w.me.playerId, bat = w.players[me].bat
  w.me.earningsK = 0 // 입단 계약금 제외
  for (const k of Object.keys(bat) as (keyof typeof bat)[]) bat[k] = 70
  addToForty(w, clubOf(w, me).split(':')[0], me)
  w.status[me].mlbDays = years * SERVICE_DAYS_PER_YEAR
  w.status[me].contract = { salaryK, yearsLeft }
  return { w, me, t: w.me.teamId }
}
const offseason = (w: World, week = 0) => { w.phase = 'offseason'; w.offseasonWeek = week }
const contract = (w: World) => w.status[w.me.playerId].contract

describe('연봉 조정', () => {
  it('서비스 4년 만료: 기존 연봉 1년 계약과 구단 제출액 협상', () => {
    const { w, me, t } = setup(), problems = rosterProblems(w)
    const r = settleContracts(w)
    expect(r.arbitrated).toContain(me)
    expect(contract(w)).toEqual({ salaryK: 1000, yearsLeft: 1 })
    expect(w.me.talks).toEqual([expect.objectContaining({
      kind: 'arbitration', teamId: t, state: 'open', deadlineWeek: 14,
      terms: { years: 1, salaryK: Math.max(MIN_SALARY_K, Math.round(arbFair(w) * ARB_FILING)) },
    })])
    expect(rosterProblems(w)).toEqual(problems)
  })
  it('제출액을 받아들일 수 있다', () => {
    const { w, t } = setup()
    settleContracts(w)
    const terms = w.me.talks[0].terms
    acceptTalk(w, t)
    expect(contract(w)).toEqual({ salaryK: terms.salaryK, yearsLeft: 1 })
  })
  it('아무것도 안 하면 캠프 시작 주에 기준액으로 확정, 조정한 해에는 연장 제안 없음', async () => {
    const { w } = setup()
    offseason(w, 1)
    const e = await nextWeek(w, ruleDecisions)
    expect(e.map(x => x.kind)).toContain('offer')
    expect(STOP_KINDS).toContain('offer')
    while (w.offseasonWeek < 14) await nextWeek(w, ruleDecisions)
    const fair = arbFair(w)
    await nextWeek(w, ruleDecisions)
    expect(w.offseasonWeek).toBe(15)
    expect(contract(w)).toEqual({ salaryK: fair, yearsLeft: 1 })
    expect(w.me.talks.every(x => x.state === 'agreed')).toBe(true)
    await nextWeek(w, ruleDecisions)
    expect(w.me.talks.some(x => x.kind === 'extension')).toBe(false)
  })
  it('거절하면 바로 청문회(기준액)', () => {
    const { w, t } = setup()
    openArbitration(w)
    const fair = arbFair(w)
    rejectTalk(w, t)
    expect(contract(w)).toEqual({ salaryK: fair, yearsLeft: 1 })
    expect(() => rejectTalk(w, t)).toThrow()
  })
  it('서비스 7년 만료는 FA: 기존 연봉 1년, 협상 없음', () => {
    const { w } = setup(7)
    settleContracts(w)
    expect(contract(w)).toEqual({ salaryK: 1000, yearsLeft: 1 })
    expect(w.me.freeAgent).toBe(true)
    expect(w.me.talks).toEqual([])
  })
})

describe('FA 거절', () => {
  it('거절했거나 협상이 깨진 구단은 그 시즌에 다시 제안하지 않는다', () => {
    const { w } = setup(7)
    settleContracts(w)
    const first = openFreeAgency(w).map(t => t.teamId)
    expect(first.length).toBeGreaterThan(1)
    w.me.talks.find(t => t.teamId === first[0])!.state = 'failed'
    for (const id of first.slice(1)) rejectTalk(w, id)
    const again = openFreeAgency(w).map(t => t.teamId)
    expect(again.filter(id => first.includes(id))).toEqual([])
  })
})

describe('연장', () => {
  it('1월 제안: 캠프 시작 주 마감, 미결이면 계약 불변·협상 제거', () => {
    const { w, t } = setup()
    offseason(w, 10)
    expect(offerExtension(w)).toMatchObject({ kind: 'extension', teamId: t, deadlineWeek: 14 })
    expect(closeTalks(w, 13)).toEqual([])
    expect(closeTalks(w, 14)).toHaveLength(1)
    expect(w.me.talks).toEqual([])
    expect(contract(w)).toEqual({ salaryK: 1000, yearsLeft: 1 })
  })
  it('advanceWeek 11주차에 제안하고 시즌 시작 때 비운다', async () => {
    const { w } = setup(7)
    offseason(w, 10)
    expect((await nextWeek(w, ruleDecisions)).map(x => x.kind)).toContain('offer')
    expect(w.me.talks[0].kind).toBe('extension')
    while (w.phase === 'offseason') await nextWeek(w, ruleDecisions)
    expect(w.phase).toBe('season')
    expect(w.me.talks).toEqual([])
  })
  it('조건이 안 맞으면 제안 없음', () => {
    for (const [years, salaryK, yearsLeft] of [[2, 1000, 1], [4, 1000, 2], [4, 1e7, 1]]) expect(offerExtension(setup(years, salaryK, yearsLeft).w)).toBeNull()
  })
  it('요청은 해마다 한 번, 서비스 3년·잔여 2년 이하·정규시즌', () => {
    const { w } = setup()
    expect(requestExtension(w)).toEqual({ ok: true })
    expect(w.me.talks[0]).toMatchObject({ kind: 'extension', deadlineWeek: null })
    expect(requestExtension(w).ok).toBe(false)
    expect(requestExtension(setup(1).w).ok).toBe(false)
    expect(requestExtension(setup(4, 1000, 3).w).ok).toBe(false)
    const off = setup().w
    offseason(off)
    expect(requestExtension(off).ok).toBe(false)
  })
  it('시즌 중 협상은 비시즌 1주차에 닫는다', () => {
    const { w } = setup()
    requestExtension(w)
    closeTalks(w, 0)
    expect(w.me.talks).toHaveLength(1)
    closeTalks(w, 1)
    expect(w.me.talks).toEqual([])
    expect(contract(w)).toEqual({ salaryK: 1000, yearsLeft: 1 })
  })
  it('수락하면 계약 교체, 은퇴하면 협상이 비고 offerTerms는 throw', async () => {
    const { w, t } = setup()
    requestExtension(w)
    const terms = w.me.talks[0].terms
    acceptTalk(w, t)
    expect(contract(w)).toEqual({ salaryK: terms.salaryK, yearsLeft: terms.years + 1 })

    const b = setup()
    requestExtension(b.w)
    requestRetire(b.w)
    expect(b.w.me.talks).toEqual([])
    await expect(offerTerms(b.w, b.t, terms, ruleDecisions)).rejects.toThrow()
    expect(contract(b.w)).toEqual({ salaryK: 1000, yearsLeft: 1 })
  })
})

describe('조정 한도', () => {
  it('청문회 기준액의 ARB_CAP_RATIO배, 예산에 잘리지 않는다', () => {
    const { w, me, t } = setup()
    for (const id of w.forty[t]) if (id !== me) w.status[id].contract = { salaryK: 100_000, yearsLeft: 1 }
    expect(teamCap(w, t, 'arbitration')).toEqual({ salaryK: Math.round(arbFair(w) * 1.1), years: 1 })
  })
})

describe('시즌 중 연장', () => {
  const signed = () => {
    const s = setup()
    requestExtension(s.w)
    s.w.me.talks[0].terms = { years: 1, salaryK: 5000 }
    acceptTalk(s.w, s.t)
    return s
  }
  it('올해 몫 1년을 더해, 다음 정산 뒤에도 새 연봉 1년이 남는다', () => {
    const { w } = signed()
    expect(contract(w)).toEqual({ salaryK: 5000, yearsLeft: 2 })
    offseason(w, 1)
    closeTalks(w, 1)
    settleContracts(w)
    expect(contract(w)).toEqual({ salaryK: 5000, yearsLeft: 1 })
  })
  it('비시즌 계약은 합의한 연수 그대로', () => {
    const { w, t } = setup()
    offseason(w, 4)
    offerExtension(w)
    const { terms } = w.me.talks[0]
    acceptTalk(w, t)
    expect(contract(w)).toEqual({ salaryK: terms.salaryK, yearsLeft: terms.years })
    expect(w.me.seasonContract).toBeNull()
  })
  it('그 시즌 수입은 옛 연봉으로 계산하고 비운다', async () => {
    const { w } = signed()
    expect(w.me.seasonContract).toEqual({ salaryK: 1000, yearsLeft: 1 })
    w.me.agent.feePct = 5
    w.phase = 'postseason'; w.postseason = { round: 'done', series: [] } as never
    await stepDay(w, { kind: 'rest' }, ruleDecisions, { fast: true })
    expect(w.me.earningsK).toBe(950)
    expect(w.me.seasonContract).toBeNull()
  })
})

describe('이적', () => {
  it('트레이드되면 협상이 새 팀을 따라간다', () => {
    const { w, t } = setup()
    requestExtension(w)
    const rng = w.rngState
    retarget(w)
    expect(w.me.talks[0].teamId).toBe(t)
    expect(w.rngState).toBe(rng)
    // 같은 레벨에 능력·나이가 같은 상대를 만들어 트레이드가 반드시 성사되게 한다
    const me = w.players[w.me.playerId], other = t === 'NYY' ? 'BOS' : 'NYY'
    const b = w.clubs[clubKey(other, w.me.level)].find(id => w.players[id].position === me.position)!
    w.players[b] = { ...structuredClone(me), id: b }
    w.me.talks[0].round = 2
    w.me.talks[0].terms = { years: 7, salaryK: 999_999 }
    const moved = tradeMe(w)!
    expect(moved).not.toBeNull()
    expect(w.me.talks[0].teamId).toBe(moved.to)
    expect(w.me.talks[0].terms).toEqual(counterAt(teamCap(w, moved.to, 'extension')!, 2))
  })
  it('아직 답하지 않은 조정 협상은 구단 제출액을 유지한다', () => {
    const { w } = setup()
    openArbitration(w)
    const terms = { ...w.me.talks[0].terms }
    w.me.talks[0].teamId = 'old'
    retarget(w)
    expect(w.me.talks[0]).toMatchObject({ teamId: w.me.teamId, terms })
  })
  it('웨이버 청구로 옮겨도 따라간다', () => {
    const { w, me, t } = setup()
    // 내 선수를 MLB에 올려 DFA한다
    const mlb = w.clubs[clubKey(t, 'MLB')], mine = w.clubs[clubOf(w, me)]
    const swap = mlb.find(id => w.players[id].position === w.players[me].position)!
    mine[mine.indexOf(me)] = swap; mlb[mlb.indexOf(swap)] = me; w.me.level = 'MLB'
    requestExtension(w)
    dfa(w, t, me)
    const r = resolveWaivers(w, { all: true })
    expect(r.claimed.map(c => c.id)).toContain(me)
    expect(w.me.teamId).not.toBe(t)
    expect(w.me.talks[0].teamId).toBe(w.me.teamId)
  })
})

describe('수입', () => {
  it('비시즌에 들어가면 연봉에서 수수료를 뺀 만큼 쌓인다', async () => {
    const { w, me } = setup(4, 1000, 2)
    w.me.agent.feePct = 5
    w.phase = 'postseason'; w.postseason = { round: 'done', series: [] } as never
    await stepDay(w, { kind: 'rest' }, ruleDecisions, { fast: true })
    expect(w.phase).toBe('offseason')
    expect(salaryOf(w, me)).toBe(1000)
    expect(w.me.earningsK).toBe(950)
  })
})

describe('에이전트 방침', () => {
  const ASKED = '에이전트가 구단에 연장 계약을 요청했습니다'
  const step = async (w: World, day: number) => {
    w.dayIndex = day
    const { events } = await stepDay(w, { kind: 'rest' }, ruleDecisions, { fast: true })
    return events.filter(e => e.text === ASKED)
  }
  it('위임한 협상에는 delegated가 남는다', async () => {
    const { w, t } = setup()
    requestExtension(w)
    expect(w.me.talks[0].delegated).toBeUndefined()
    await delegate(w, t, ruleDecisions)
    expect(w.me.talks[0].delegated).toBe(true)
  })
  it('FA까지 가기면 구단 연장 제안을 받지 않는다', () => {
    const { w } = setup()
    offseason(w, 4)
    w.me.strategy = 'market'
    expect(offerExtension(w)).toBeNull()
    delete w.me.strategy
    expect(offerExtension(w)).not.toBeNull()
  })
  it('연장 계약 노리기면 정규시즌 60일째에 에이전트가 요청한다', async () => {
    const { w, t } = setup()
    w.me.strategy = 'extend'
    expect(await step(w, 60)).toEqual([expect.objectContaining({ kind: 'offer' })])
    expect(w.me.talks).toEqual([expect.objectContaining({ kind: 'extension', teamId: t })])
    expect(w.me.extensionAsked).toBe(w.year)
  })
  it('59일째·방침 없음·자격 없음·이미 요청·이미 협상 중이면 요청하지 않는다', async () => {
    const cases: [ReturnType<typeof setup>, number, (s: ReturnType<typeof setup>) => void][] = [
      [setup(), 59, () => {}],
      [setup(), 60, s => { delete s.w.me.strategy }],
      [setup(1), 60, () => {}],
      [setup(), 60, s => { s.w.me.extensionAsked = s.w.year }],
      [setup(), 60, s => { openTalk(s.w, 'extension', s.t, null) }],
    ]
    for (const [s, day, prepare] of cases) {
      s.w.me.strategy = 'extend'
      prepare(s)
      expect(await step(s.w, day)).toEqual([])
    }
  })
})
