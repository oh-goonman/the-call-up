import { createRng, hashSeed, pick } from '../sim/rng'
import { NAMES } from '../data/names'
import { marketValue } from './market'
import { AGENT_EVAL_SPREAD, AGENT_FEE_PCT, AGENT_TIERS } from './rules'
import type { Agent, World } from './world'

/** 단계별 내 에이전트. 이름은 시드와 단계로만 정해지고 월드 rng 흐름을 쓰지 않는다. */
export function myAgent(seed: number, tier: Agent['tier'] = 0): Agent {
  const rng = createRng(hashSeed(seed, 'agent', tier))
  return { name: `${pick(rng, NAMES.USA.first)} ${pick(rng, NAMES.USA.last)}`, feePct: AGENT_FEE_PCT, tier }
}

export const agentPerks = (world: World) => AGENT_TIERS[world.me.agent.tier]

/** 시장 가치가 다음 조건을 넘었으면 에이전트를 올린다. 새 사람이라 쌓인 신뢰와 기억은 없다. */
export function promoteAgent(world: World): boolean {
  const mv = marketValue(world, world.me.playerId)
  const tier = AGENT_TIERS.reduce<number>((best, t, i) => (mv >= t.minValueK ? i : best), 0) as Agent['tier']
  if (tier <= world.me.agent.tier) return false
  world.me.agent = myAgent(world.seed, tier)
  delete world.npcs.agent
  return true
}

/** 에이전트가 보는 내 시장 가치 범위(K$). 해마다 달라진다. */
export function marketEstimate(world: World): { lo: number; hi: number } {
  const mv = marketValue(world, world.me.playerId)
  const err = (1 - agentPerks(world).skill) * AGENT_EVAL_SPREAD + 0.02
  const rng = createRng(hashSeed(world.seed, 'eval', world.year))
  const u = () => 0.5 + 0.5 * rng.next()
  return { lo: Math.round(mv * (1 - err * u())), hi: Math.round(mv * (1 + err * u())) }
}
