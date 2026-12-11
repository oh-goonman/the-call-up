import { createRng, hashSeed, pick } from '../sim/rng'
import { NAMES } from '../data/names'
import { marketValue } from './market'
import { AGENT_EVAL_SPREAD } from './rules'
import type { Agent, World } from './world'

const GRADES = [[0.3, 4], [0.6, 5], [0.9, 6]] as const

/** 에이전트 후보 3명. 시드로만 정해지고 월드 rng 흐름을 쓰지 않는다. */
export function agentCandidates(seed: number): Agent[] {
  return GRADES.map(([skill, feePct], i) => {
    const rng = createRng(hashSeed(seed, 'agent', i))
    return { name: `${pick(rng, NAMES.USA.first)} ${pick(rng, NAMES.USA.last)}`, skill, feePct }
  })
}

/** 에이전트가 보는 내 시장 가치 범위(K$). 실력이 좋을수록 좁고, 해마다 달라진다. */
export function marketEstimate(world: World): { lo: number; hi: number } {
  const mv = marketValue(world, world.me.playerId)
  const err = (1 - world.me.agent.skill) * AGENT_EVAL_SPREAD + 0.02
  const rng = createRng(hashSeed(world.seed, 'eval', world.year))
  const u = () => 0.5 + 0.5 * rng.next()
  return { lo: Math.round(mv * (1 - err * u())), hi: Math.round(mv * (1 + err * u())) }
}
