import { myAgent, marketEstimate, promoteAgent } from '../../src/career/agents'
import { TEAMS } from '../../src/data/teams'
import { advanceWeek } from '../../src/career/career'
import { valueK } from '../../src/career/clauses'
import { ruleDecisions } from '../../src/career/decisions'
import { marketValue } from '../../src/career/market'
import { offerTerms, openTalk, teamCap } from '../../src/career/negotiation'
import { AGENT_TIERS } from '../../src/career/rules'
import { npcOf } from '../../src/npc/state'
import { fromJson, toJson } from '../../src/save'
import { newWorld } from './fixtures'

type W = ReturnType<typeof newWorld>
const tier = (w: W, t: 0 | 1 | 2) => { w.me.agent = { ...w.me.agent, tier: t }; return w }
/** 시장 가치를 크게 올린다 */
const star = (w: W) => { const p = w.players[w.me.playerId]; Object.assign(p.bat, { contact: 95, power: 95, eye: 95, speed: 95, fielding: 95, arm: 95 }); p.age = 27; return w }

it('처음에는 신인 담당이고 같은 시드면 같은 이름', () => {
  expect(myAgent(7)).toEqual(myAgent(7))
  expect(newWorld(1).me.agent).toEqual(myAgent(1))
  expect(myAgent(1)).toMatchObject({ tier: 0, feePct: 5 })
})
it('시장 가치가 조건을 넘으면 올라가고 내려가지 않는다. 새 에이전트의 신뢰는 처음부터', () => {
  const w = newWorld(1), rookie = w.me.agent.name
  expect(promoteAgent(w)).toBe(false)
  npcOf(w, 'agent').trust = 90
  expect(promoteAgent(star(w))).toBe(true)
  expect(w.me.agent).toMatchObject({ tier: 2, feePct: 5 }); expect(w.me.agent.name).not.toBe(rookie)
  expect(npcOf(w, 'agent').trust).toBe(50)
  Object.assign(w.players[w.me.playerId].bat, { contact: 20, power: 20, eye: 20, speed: 20, fielding: 20, arm: 20 })
  expect(promoteAgent(w)).toBe(false); expect(w.me.agent.tier).toBe(2)
})
it('비시즌 첫 주에 올라가고 에이전트가 인사한다', async () => {
  const w = star(newWorld(1))
  w.phase = 'offseason'; w.offseasonWeek = 0; w.aflDone = w.year
  const events = await advanceWeek(w, ruleDecisions)
  expect(w.me.agent.tier).toBe(2)
  expect(events.find(e => e.from === 'agent')?.text).toContain(w.me.agent.name)
})
it('저장한 단계는 남고, 에이전트를 고르던 저장은 신인 담당이 된다', () => {
  const load = (w: W) => { const r = fromJson(toJson(w)); return r.ok ? r.world.me.agent : null }
  expect(load(tier(newWorld(1), 2))).toMatchObject({ tier: 2 })
  const old = newWorld(1)
  old.me.agent = { name: '옛 에이전트', skill: 0.9, feePct: 6 } as never
  expect(load(old)).toEqual({ name: '옛 에이전트', tier: 0, feePct: 5 })
})
it('추정 범위는 시장 가치를 품고 단계가 높을수록 좁다', () => {
  const width = (t: 0 | 1 | 2) => { const w = tier(newWorld(1), t); const e = marketEstimate(w), mv = marketValue(w, w.me.playerId); expect(e.lo).toBeLessThanOrEqual(mv); expect(e.hi).toBeGreaterThanOrEqual(mv); return (e.hi - e.lo) / mv }
  expect(width(2)).toBeLessThan(width(1)); expect(width(1)).toBeLessThan(width(0))
})
it('구단 최대 금액은 예산이 남는 구단에서 단계가 높을수록 크다', () => {
  const caps = (t: 0 | 1 | 2) => { const w = tier(newWorld(1), t); Object.assign(w.players[w.me.playerId].bat, { contact: 62, power: 62, eye: 62 }); return TEAMS.map(x => teamCap(w, x.id, 'fa')?.salaryK ?? 0) }
  const [low, mid, high] = [caps(0), caps(1), caps(2)]
  low.forEach((v, i) => { expect(mid[i]).toBeGreaterThanOrEqual(v); expect(high[i]).toBeGreaterThanOrEqual(mid[i]) })
  expect(high.some((v, i) => v > low[i] * 1.1)).toBe(true)
})
it('조항으로 깎이는 연봉을 덜어 주고, 연봉을 올려 주는 조항은 그대로다', () => {
  const at = (t: 0 | 1 | 2, extra: object) => valueK(tier(newWorld(1), t), { salaryK: 10_000, years: 3, ...extra })
  expect(at(0, { noTrade: true })).toBeCloseTo(10_400)
  expect(at(1, { noTrade: true })).toBeCloseTo(10_240)
  expect(at(2, { noTrade: true })).toBeCloseTo(10_080)
  expect(at(2, { option: { by: 'club', salaryK: 10_000 } })).toBeCloseTo(9_600)
})
it('거물은 협상 결렬 때 프런트 신뢰가 덜 깎인다', async () => {
  const lost = async (t: 0 | 1 | 2) => {
    const w = tier(star(newWorld(1)), t), team = w.me.teamId
    w.phase = 'offseason'
    const talk = openTalk(w, 'extension', team, 14)!
    talk.round = 2 // 마지막 라운드의 무리한 요구는 반드시 깨진다
    const before = npcOf(w, 'front', team).trust
    expect(await offerTerms(w, team, { salaryK: talk.terms.salaryK * 5, years: talk.terms.years }, ruleDecisions)).toBe('broken')
    return before - npcOf(w, 'front', team).trust
  }
  expect(await lost(0)).toBeCloseTo(5); expect(await lost(2)).toBeCloseTo(2)
})
it('단계 표: 결렬 위험은 내려가고 FA 제안 구단은 늘어난다', () => {
  expect(AGENT_TIERS.map(t => t.breakMult)).toEqual([1, 0.8, 0.6])
  expect(AGENT_TIERS.map(t => t.faOffers)).toEqual([0, 1, 2])
})
