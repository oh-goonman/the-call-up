import { agentCandidates, marketEstimate } from '../../src/career/agents'
import { marketValue } from '../../src/career/market'
import { newWorld } from './fixtures'

it('에이전트 후보 3명, 같은 시드면 같은 이름', () => {
  expect(agentCandidates(7)).toEqual(agentCandidates(7))
  expect(agentCandidates(7).map(a => [a.skill, a.feePct])).toEqual([[0.3, 4], [0.6, 5], [0.9, 6]])
})
it('agentIndex가 me.agent를 정하고 월드의 나머지는 같다', () => {
  const a = newWorld(1), b = newWorld(1, { agentIndex: 2 })
  expect(a.me.agent).toEqual(agentCandidates(1)[1])
  expect(b.me.agent).toEqual(agentCandidates(1)[2])
  expect(b.rngState).toBe(a.rngState)
  expect(b.players).toEqual(a.players)
  expect(b.me).toMatchObject({ talks: [], entry: a.me.entry, extensionAsked: 0, freeAgent: false })
})
it('평가 범위는 시장 가치를 품고, 실력이 좋을수록 좁다', () => {
  const w = newWorld(1)
  const width = (i: number) => { w.me.agent = agentCandidates(1)[i]; const e = marketEstimate(w); const mv = marketValue(w, w.me.playerId); expect(e.lo).toBeLessThanOrEqual(mv); expect(e.hi).toBeGreaterThanOrEqual(mv); return (e.hi - e.lo) / mv }
  expect(width(2)).toBeLessThan(width(0))
})
