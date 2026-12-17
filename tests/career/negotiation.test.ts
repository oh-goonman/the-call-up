import { describe, expect, it } from 'vitest'
import { ruleDecisions, type Decisions } from '../../src/career/decisions'
import { marketValue } from '../../src/career/market'
import { acceptTalk, counterAt, hearing, offerTerms, openTalk, teamCap } from '../../src/career/negotiation'
import { rosterProblems } from '../../src/career/roster'
import { ARB_MAX_K, FA_STAR_VALUE_K, MIN_SALARY_K } from '../../src/career/rules'
import { clubKey, type Talk, type Terms, type World } from '../../src/career/world'
import { npcOf } from '../../src/npc/state'
import { createRng, hashSeed } from '../../src/sim/rng'
import { newWorld, nextWeek } from './fixtures'

function setup(seed = 1, kind: Talk['kind'] = 'extension') {
  const w = newWorld(seed), me = w.me.playerId, t = w.me.teamId
  const bat = w.players[me].bat
  for (const k of Object.keys(bat) as (keyof typeof bat)[]) bat[k] = 70
  w.status[me].mlbDays = 7 * 172
  w.status[me].contract = { salaryK: 3000, yearsLeft: 1 }
  // 초기 명단은 예산을 넘긴 팀이 많다. 한도가 최저 연봉에 붙지 않게 동료 연봉을 낮춘다
  for (const f of Object.values(w.forty)) for (const id of f) if (id !== me) w.status[id].contract = { salaryK: MIN_SALARY_K, yearsLeft: 1 }
  if (kind !== 'fa') openTalk(w, kind, t, null)
  return { w, me, t }
}
const talk = (w: World) => w.me.talks[0]
const answer = (action: 'accept' | 'counter', salaryK: number, years: number): Decisions =>
  ({ ...ruleDecisions, negotiate: async () => ({ action, salaryK, years, line: '' }) })
const roll = (w: World, round: number) => createRng(hashSeed(w.seed, 'talk', w.year, w.me.teamId, 'extension', round)).next()
/** 1라운드 결렬 주사위가 p 이상인(=결렬되지 않는) 시드 */
function safeSetup() {
  for (let seed = 1; ; seed++) {
    const s = setup(seed)
    if (roll(s.w, 1) >= 0.05) return s
  }
}

describe('openTalk', () => {
  it('첫 제시는 1라운드 역제안이고, 열린 협상이 있으면 null, 닫힌 협상은 바꾼다', () => {
    const { w, t } = setup()
    expect(talk(w)).toMatchObject({ teamId: t, round: 0, state: 'open', terms: counterAt(teamCap(w, t, 'extension')!, 1), history: [] })
    expect(openTalk(w, 'extension', t, null)).toBeNull()
    talk(w).state = 'failed'
    expect(openTalk(w, 'arbitration', t, 3)).toMatchObject({ kind: 'arbitration', state: 'open', deadlineWeek: 3 })
    expect(w.me.talks).toHaveLength(1)
    expect(talk(w).terms.years).toBe(1)
  })
  it('FA는 관심 없는 팀(내 실력 부족)이면 null', () => {
    const { w, me, t } = setup(1, 'fa')
    for (const k of Object.keys(w.players[me].bat) as (keyof typeof w.players[string]['bat'])[]) w.players[me].bat[k] = 1
    expect(teamCap(w, t, 'fa')).toBeNull()
    expect(openTalk(w, 'fa', t, 3)).toBeNull()
    expect(teamCap(w, t, 'extension')).not.toBeNull()
  })
  it('final 협상이 있으면 새로 열지 않는다', () => {
    const { w, t } = setup()
    talk(w).state = 'final'
    expect(openTalk(w, 'extension', t, null)).toBeNull()
    expect(talk(w).state).toBe('final')
  })
})

const overBudget = (w: World) => {
  for (const f of Object.values(w.forty)) for (const id of f) if (id !== w.me.playerId) w.status[id].contract = { salaryK: 100_000, yearsLeft: 1 }
}

describe('teamCap 예산', () => {
  it('예산을 넘긴 내 팀의 연장 한도는 현재 연봉 이상', () => {
    const { w, me, t } = setup()
    w.forty[t].push(me)
    overBudget(w)
    expect(marketValue(w, me)).toBeGreaterThan(3000)
    expect(teamCap(w, t, 'extension')!.salaryK).toBe(3000)
  })
  it('예산을 넘긴 팀은 평범한 선수에게 FA 제안이 없고(현 소속 포함), 최상급에게는 넘겨서라도 제안한다', () => {
    const { w, me, t } = setup(1, 'fa')
    overBudget(w)
    expect(teamCap(w, t, 'fa')!.salaryK).toBeGreaterThanOrEqual(Math.floor(marketValue(w, me) * 0.7))
    const bat = w.players[me].bat
    for (const k of Object.keys(bat) as (keyof typeof bat)[]) bat[k] = 58
    expect(marketValue(w, me)).toBeLessThan(FA_STAR_VALUE_K)
    expect(teamCap(w, t, 'fa')).toBeNull()
    expect(teamCap(w, t === 'NYY' ? 'BOS' : 'NYY', 'fa')).toBeNull()
  })
  it('여유가 있는 팀은 FA 한도가 있다', () => {
    const { w, me, t } = setup(1, 'fa')
    w.players[me].position = 'DH'
    const cap = teamCap(w, t === 'NYY' ? 'BOS' : 'NYY', 'fa')!
    expect(cap.salaryK).toBeGreaterThanOrEqual(Math.floor(marketValue(w, me) * 0.7))
  })
})

describe('비시즌 정산 전에 맺은 연장', () => {
  it.each(['acceptTalk', 'offerTerms'] as const)('0주차에 %s로 맺은 1년 계약은 1주차 정산 뒤에도 1년 남고 조정이 열리지 않는다', async how => {
    const { w, me, t } = setup()
    w.forty[t].push(me)
    w.status[me].mlbDays = 4 * 172
    w.phase = 'offseason'; w.offseasonWeek = 0
    const d = { salaryK: counterAt(teamCap(w, t, 'extension')!, 1).salaryK, years: 1 }
    talk(w).terms = d
    if (how === 'acceptTalk') acceptTalk(w, t)
    else await offerTerms(w, t, d, ruleDecisions)
    expect(w.status[me].contract).toEqual({ salaryK: d.salaryK, yearsLeft: 2 })
    expect(w.me.seasonContract).toBeFalsy()
    await nextWeek(w, ruleDecisions)
    await nextWeek(w, ruleDecisions)
    expect(w.status[me].contract).toEqual({ salaryK: d.salaryK, yearsLeft: 1 })
    expect(w.me.talks.some(x => x.kind === 'arbitration')).toBe(false)
  })
  it('정산이 끝난 뒤(2주차)의 계약은 연수를 더하지 않는다', () => {
    const { w, me, t } = setup()
    w.phase = 'offseason'; w.offseasonWeek = 2
    acceptTalk(w, t)
    expect(w.status[me].contract!.yearsLeft).toBe(talk(w).terms.years)
  })
})

describe('offerTerms', () => {
  it('1라운드 역제안 이하 요구는 바로 합의', async () => {
    const { w, me, t } = setup(), d = counterAt(teamCap(w, t, 'extension')!, 1)
    const never: Decisions = { ...ruleDecisions, negotiate: async () => { throw new Error('부르면 안 됨') } }
    expect(await offerTerms(w, t, d, never)).toBe('agreed')
    expect(w.status[me].contract).toEqual({ salaryK: d.salaryK, yearsLeft: d.years + 1 })
    expect(talk(w)).toMatchObject({ state: 'agreed', terms: d, round: 1 })
    expect(talk(w).history.map(h => h.by)).toEqual(['me', 'team'])
    expect(w.news.at(-1)!.text).toContain('계약')
    expect(rosterProblems(w)).toEqual([])
  })
  it('한도 안의 요구는 3라운드 안에 합의된다', async () => {
    const { w, me, t } = setup(), cap = teamCap(w, t, 'extension')!, seen: string[] = []
    while (talk(w).state === 'open') seen.push(await offerTerms(w, t, cap, ruleDecisions))
    expect(seen).toEqual(['counter', 'counter', 'agreed'])
    expect(w.status[me].contract).toEqual({ salaryK: cap.salaryK, yearsLeft: cap.years + 1 })
  })
  it('LLM이 한도를 넘겨 답하면 한도로 자른다', async () => {
    const { w, me, t } = safeSetup(), cap = teamCap(w, t, 'extension')!
    const d = { salaryK: Math.round(cap.salaryK * 1.01), years: cap.years }
    expect(await offerTerms(w, t, d, answer('counter', 1e9, 99))).toBe('counter')
    expect(talk(w).terms).toEqual(cap)
    expect(w.status[me].contract).toEqual({ salaryK: 3000, yearsLeft: 1 })
  })
  it('한도 밖 요구에 대한 accept는 역제안으로 본다', async () => {
    const { w, me, t } = safeSetup(), cap = teamCap(w, t, 'extension')!
    const d = { salaryK: Math.round(cap.salaryK * 1.01), years: cap.years }
    expect(await offerTerms(w, t, d, answer('accept', d.salaryK, d.years))).toBe('counter')
    expect(talk(w).terms).toEqual(cap)
    expect(w.status[me].contract).toEqual({ salaryK: 3000, yearsLeft: 1 })
  })
  it('역제안의 옵션 연봉은 내 요구가 아니라 역제안 연봉을 따른다', async () => {
    const { w, t } = safeSetup(), cap = teamCap(w, t, 'extension')!
    const salaryK = Math.round(cap.salaryK * 1.01)
    expect(await offerTerms(w, t, { salaryK, years: cap.years, option: { by: 'player', salaryK } }, answer('counter', 1, cap.years))).toBe('counter')
    expect(talk(w).terms.option).toEqual({ by: 'player', salaryK: talk(w).terms.salaryK })
  })
  it('NaN·음수 역제안은 규칙값 이상 한도 이하', async () => {
    const { w, t } = safeSetup(), cap = teamCap(w, t, 'extension')!
    const d = { salaryK: Math.round(cap.salaryK * 1.01), years: cap.years }
    expect(await offerTerms(w, t, d, answer('counter', NaN, -3))).toBe('counter')
    expect(talk(w).terms).toEqual({ salaryK: counterAt(cap, 1).salaryK, years: 1 })
  })
  it('역제안이 요구 이상이면 합의', async () => {
    const { w, me, t } = setup(), cap = teamCap(w, t, 'extension')!
    expect(await offerTerms(w, t, cap, answer('counter', cap.salaryK, cap.years))).toBe('agreed')
    expect(w.status[me].contract).toEqual({ salaryK: cap.salaryK, yearsLeft: cap.years + 1 })
  })
  it('한도의 3배 요구는 p=0.9: 결렬되거나 역제안, 신뢰 하락', async () => {
    const { w, me, t } = setup(), cap = teamCap(w, t, 'extension')!
    const r = await offerTerms(w, t, { salaryK: cap.salaryK * 3, years: cap.years }, ruleDecisions)
    expect(r).toBe(roll(w, 1) < 0.9 ? 'broken' : 'counter')
    expect(npcOf(w, 'front', t).trust).toBe(r === 'broken' ? 45 : 47)
    expect(w.status[me].contract).toEqual({ salaryK: 3000, yearsLeft: 1 })
  })
  it('3라운드까지 한도 밖이면 결렬', async () => {
    const { w, t } = setup(), cap = teamCap(w, t, 'extension')!
    talk(w).round = 2
    expect(await offerTerms(w, t, { salaryK: cap.salaryK + 1, years: cap.years }, ruleDecisions)).toBe('broken')
    expect(talk(w).state).toBe('failed')
  })
  it('조정이 결렬되면 청문회로 계약한다', async () => {
    const { w, me, t } = setup(1, 'arbitration')
    w.status[me].mlbDays = 4 * 172
    const cap = teamCap(w, t, 'arbitration')!, d = { salaryK: cap.salaryK * 3, years: 1 }
    talk(w).round = 2
    const want = hearing(w, talk(w), d)
    expect(await offerTerms(w, t, d, ruleDecisions)).toBe('agreed')
    expect(talk(w)).toMatchObject({ state: 'agreed', terms: want })
    expect(w.status[me].contract).toEqual({ salaryK: want.salaryK, yearsLeft: 1 })
  })
  it('FA 합의는 final로 두고 계약·소속을 바꾸지 않는다', async () => {
    const { w, me, t } = setup(1, 'fa')
    w.players[me].position = 'DH'
    const other = t === 'NYY' ? 'BOS' : 'NYY'
    const o = openTalk(w, 'fa', other, 3)!
    expect(o).not.toBeNull()
    const d: Terms = { ...o.terms }, club = [...w.clubs[clubKey(other, 'MLB')]]
    expect(await offerTerms(w, other, d, ruleDecisions)).toBe('agreed')
    expect(o).toMatchObject({ state: 'final', terms: d })
    expect(w.status[me].contract).toEqual({ salaryK: 3000, yearsLeft: 1 })
    expect(w.me.teamId).toBe(t)
    expect(w.clubs[clubKey(other, 'MLB')]).toEqual(club)
    expect(() => acceptTalk(w, other)).toThrow()
  })
  it('같은 저장에서 같은 요구는 같은 결과', async () => {
    const { w, t } = setup(), copy = JSON.parse(JSON.stringify(w)) as World, rngState = w.rngState
    const cap = teamCap(w, t, 'extension')!, d = { salaryK: Math.round(cap.salaryK * 1.3), years: cap.years }
    expect(await offerTerms(w, t, d, ruleDecisions)).toBe(await offerTerms(copy, t, d, ruleDecisions))
    expect(copy.me.talks).toEqual(w.me.talks)
    expect(w.rngState).toBe(rngState)
  })
  it('열려 있지 않은 협상·잘못된 요구·은퇴는 throw', async () => {
    const { w, t } = setup(), cap = teamCap(w, t, 'extension')!
    for (const bad of [{ salaryK: 1000, years: 0 }, { salaryK: 1000, years: 16 }, { salaryK: 1000.5, years: 1 }, { salaryK: MIN_SALARY_K - 1, years: 1 }, { salaryK: NaN, years: 1 }])
      await expect(offerTerms(w, t, bad, ruleDecisions)).rejects.toThrow()
    expect(talk(w).round).toBe(0)
    w.me.retired = true
    await expect(offerTerms(w, t, cap, ruleDecisions)).rejects.toThrow()
    w.me.retired = false
    talk(w).state = 'failed'
    await expect(offerTerms(w, t, cap, ruleDecisions)).rejects.toThrow()
    expect(() => acceptTalk(w, t)).toThrow()
  })
})

describe('acceptTalk · hearing', () => {
  it('제시 조건으로 계약한다', () => {
    const { w, me, t } = setup(), terms = talk(w).terms
    acceptTalk(w, t)
    expect(w.status[me].contract).toEqual({ salaryK: terms.salaryK, yearsLeft: terms.years + 1 })
    expect(talk(w).state).toBe('agreed')
  })
  it('청문회는 기준액에 가까운 쪽', () => {
    const { w, me } = setup(1, 'arbitration')
    w.status[me].mlbDays = 4 * 172
    const fair = Math.max(3000, Math.min(ARB_MAX_K, Math.round(marketValue(w, me) * 0.6))), filing = Math.round(fair * 0.85)
    expect(hearing(w, talk(w), { salaryK: fair, years: 1 })).toEqual({ salaryK: fair, years: 1 })
    expect(hearing(w, talk(w), { salaryK: fair * 2, years: 1 })).toEqual({ salaryK: filing, years: 1 })
  })
})
