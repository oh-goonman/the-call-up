import { fixNumbers } from '../../src/career/numbers'
import { describe, expect, it } from 'vitest'
import { fastForward, stepDay } from '../../src/career/career'
import { respondChoice } from '../../src/career/choices'
import { settleContracts } from '../../src/career/contracts'
import { ruleDecisions } from '../../src/career/decisions'
import { signWith } from '../../src/career/my-contract'
import { sign } from '../../src/career/negotiation'
import { moveMe } from '../../src/career/offseason'
import { addToForty, removeFromForty, rosterProblems } from '../../src/career/roster'
import { MINOR_LEVEL_SALARY_K, MINOR_SALARY_K, SERVICE_DAYS_PER_YEAR } from '../../src/career/rules'
import { settleWaivers } from '../../src/career/waivers'
import { clubKey, type Contract, type Terms, type World } from '../../src/career/world'
import { loadWorld, saveWorld, toJson, type KeyValueStore } from '../../src/save'
import { newWorld, nextWeek } from './fixtures'

const rate = (w: World, id: string, v: number) => {
  const p = w.players[id]
  for (const r of [p.bat, p.pitch ?? {}] as Record<string, number>[]) for (const k of Object.keys(r)) r[k] = v
}
const faTalks = (w: World) => w.me.talks.filter(t => t.kind === 'fa' && (t.state === 'open' || t.state === 'final'))

/** AAA의 40인 밖 선수. */
function outOfForty(contract: Contract, years: number, rating: number) {
  const w = newWorld(), id = w.me.playerId
  rate(w, id, rating)
  moveMe(w, 'AAA')
  removeFromForty(w, w.me.teamId, id)
  w.status[id].mlbDays = years * SERVICE_DAYS_PER_YEAR
  w.status[id].contract = contract
  return { w, id }
}

describe('계약 조항 시즌 통합', () => {
  it('조항 계약으로 두 시즌+비시즌을 아무 선택 없이 돌려도 끝까지 진행, rosterProblems [], earningsK 증가', async () => {
    const w = newWorld(), id = w.me.playerId
    rate(w, id, 70)
    moveMe(w, 'MLB')
    addToForty(w, w.me.teamId, id)
    w.status[id].mlbDays = 7 * SERVICE_DAYS_PER_YEAR
    w.status[id].contract = { salaryK: 1000, yearsLeft: 1 }
    const terms: Terms = {
      years: 2, salaryK: 5000, bonusK: 1000, deferPct: 0.3, incentive: { kind: 'g', target: 1, bonusK: 500 },
      option: { by: 'player', salaryK: 6000 }, optOutAfter: 1, noTrade: true, noDemotion: true,
    }
    sign(w, { kind: 'extension', teamId: w.me.teamId, round: 0, state: 'open', terms, history: [], deadlineWeek: null }, terms, '연장 계약')
    let choices = 0

    for (let season = 0; season < 2; season++) {
      const year = w.year, before = w.me.earningsK
      for (let i = 0; i < 100 && w.phase !== 'offseason'; i++) await fastForward(w, 'seasonEnd', ruleDecisions)
      expect(w.phase).toBe('offseason')
      expect(w.me.earningsK).toBeGreaterThan(before)
      expect(rosterProblems(w)).toEqual([])
      while (w.phase === 'offseason' && !w.me.retired) {
        const wk = w.offseasonWeek
        await nextWeek(w, ruleDecisions)
        if (w.me.choice) choices++
        if (wk !== 1) expect(rosterProblems(w)).toEqual([]) // 1주(은퇴)의 빈자리는 2주 재편에서 채워진다
      }
      expect(w.me.retired).toBe(false)
      expect(w.year).toBe(year + 1)
      expect(w.me.choice).toBeNull()
    }
    expect(choices).toBeGreaterThan(0) // 옵트아웃 선택지를 지나쳤다
  }, 300000)

  it('선택 대기 중 저장→불러오기 후 같은 응답은 같은 결과', async () => {
    const expiring = (contract: Partial<Contract>) => () => {
      const w = newWorld(), id = w.me.playerId
      rate(w, id, 70)
      addToForty(w, w.me.teamId, id)
      w.status[id].mlbDays = 7 * SERVICE_DAYS_PER_YEAR
      w.status[id].contract = { salaryK: 1000, yearsLeft: 1, ...contract }
      w.phase = 'offseason'; w.offseasonWeek = 1
      settleContracts(w)
      return w
    }
    const cases = {
      option: expiring({ option: { by: 'player', salaryK: 2000 } }),
      optout: expiring({ yearsLeft: 4, optOutAt: 3 }),
      outright: () => {
        const { w, id } = outOfForty({ salaryK: 2000, yearsLeft: 3 }, 4, 20)
        w.waivers.push({ id, teamId: w.me.teamId, sinceDay: 0 })
        settleWaivers(w, () => {}, { all: true })
        rate(w, id, 70)
        return w
      },
      minorOptout: () => {
        const { w } = outOfForty({ salaryK: MINOR_SALARY_K, yearsLeft: 1, minor: true }, 6, 70)
        w.me.choice = { kind: 'minorOptout' }
        return w
      },
    }
    const data = new Map<string, string>()
    const store: KeyValueStore = { getItem: k => data.get(k) ?? null, setItem: (k, v) => { data.set(k, v) }, removeItem: k => { data.delete(k) } }
    for (const [kind, make] of Object.entries(cases)) for (const yes of [true, false]) {
      const w = make()
      fixNumbers(w) // 불러올 때 번호를 정리하니 저장 전에도 정리해 둔다
      expect(w.me.choice).toEqual({ kind })
      await saveWorld(store, w)
      const r = await loadWorld(store)
      if (!r?.ok) throw new Error('불러오기 실패')
      expect(r.world.me.choice).toEqual({ kind })
      respondChoice(w, yes); respondChoice(r.world, yes)
      expect(toJson(r.world)).toBe(toJson(w))
    }
  }, 60000)

  it('outright 거부 → 마이너 서명 → 옵트아웃 → 재계약 연쇄', async () => {
    const { w, id } = outOfForty({ salaryK: 2000, yearsLeft: 3 }, 6, 20)
    // MLB 자리를 모두 채워 마이너 제안만 오게 한다
    for (const [k, ids] of Object.entries(w.clubs)) if (k.endsWith(':MLB')) for (const x of ids) rate(w, x, 90)
    w.waivers.push({ id, teamId: w.me.teamId, sinceDay: 0 })
    settleWaivers(w, () => {}, { all: true })
    expect(w.me.choice).toEqual({ kind: 'outright' })
    rate(w, id, 43)

    const signMinor = () => {
      expect(w.me.freeAgent).toBe(true)
      const offers = faTalks(w)
      expect(offers.length).toBeGreaterThan(0)
      expect(offers.every(t => t.terms.minor)).toBe(true)
      const team = (offers.find(t => t.teamId !== w.me.teamId) ?? offers[0]).teamId
      signWith(w, team)
      expect(w.me.freeAgent).toBe(false)
      expect(w.clubs[clubKey(team, 'AAA')]).toContain(id)
      expect(w.status[id].contract).toEqual({ salaryK: MINOR_LEVEL_SALARY_K.AAA, yearsLeft: offers.find(t => t.teamId === team)!.terms.years, minor: true })
      expect(rosterProblems(w)).toEqual([])
    }
    respondChoice(w, true)
    signMinor()

    w.dayIndex = 34 // 다음 날이 5월 1일 옵트아웃 날짜
    await stepDay(w, { kind: 'rest' }, ruleDecisions, { fast: true })
    expect(w.me.choice).toEqual({ kind: 'minorOptout' })
    respondChoice(w, true)
    signMinor()

    await stepDay(w, { kind: 'rest' }, ruleDecisions, { fast: true })
    expect(w.dayIndex).toBe(36)
    expect(rosterProblems(w)).toEqual([])
  })
})
