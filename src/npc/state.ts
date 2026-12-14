import { NAMES } from '../data/names'
import type { Nationality } from '../data/teams'
import { createRng, hashSeed, pick } from '../sim/rng'
import { styleMods } from '../career/style'
import type { World } from '../career/world'

export type NpcRole = 'manager' | 'coach' | 'medical' | 'front' | 'media' | 'agent'
export type NpcState = { name: string; trust: number; memory: string[] }   // trust 0~100, memory 최대 10개
export const ROLE_KO: Record<NpcRole, string> = { manager: '감독', coach: '코치', medical: '메디컬', front: '프런트', media: '기자', agent: '에이전트' }
const MEMORY_MAX = 10, SENTENCE_MAX = 60

/** 그 팀(기본: 내 소속 팀)의 그 역할 NPC. 처음 부르면 이름을 정해 world.npcs에 넣는다. 월드 난수는 쓰지 않는다.
 *  에이전트는 팀과 무관하게 하나(key `agent`)이고 이름은 내 에이전트를 따른다. */
export function npcOf(world: World, role: NpcRole, teamId = world.me.teamId): NpcState {
  if (role === 'agent') {
    const n = (world.npcs.agent ??= { name: '', trust: 50, memory: [] })
    n.name = world.me.agent.name
    return n
  }
  const key = `${teamId}:${role}`
  return (world.npcs[key] ??= (() => {
    const rng = createRng(hashSeed(world.seed, 'npc', teamId, role))
    const names = NAMES[teamId.startsWith('intl-') ? teamId.slice(5) as Nationality : 'USA'] // 대표팀 감독은 그 나라 이름
    return { name: `${pick(rng, names.first)} ${pick(rng, names.last)}`, trust: 50, memory: [] }
  })())
}

export function adjustTrust(world: World, role: NpcRole, delta: number, teamId = world.me.teamId): void {
  const n = npcOf(world, role, teamId)
  const m = delta > 0 && teamId === world.me.teamId ? styleMods(world) : null // 오르는 값에만 성향을 곱한다
  const up = (role === 'manager' ? m?.managerUp : role === 'coach' ? m?.coachUp : 1) ?? 1
  n.trust = Math.min(100, Math.max(0, n.trust + delta * up))
}

export function remember(world: World, role: NpcRole, text: string, teamId = world.me.teamId): void {
  const n = npcOf(world, role, teamId)
  n.memory.push(text.slice(0, SENTENCE_MAX))
  if (n.memory.length > MEMORY_MAX) n.memory.splice(0, n.memory.length - MEMORY_MAX)
}

/** 프런트 결정이 실제로 적용된 뒤 신뢰도·기억을 갱신한다. */
export function noteFront(world: World, move: 'promote' | 'demote'): void {
  adjustTrust(world, 'front', move === 'promote' ? 3 : -3)
  remember(world, 'front', move === 'promote' ? '승격시킴' : '강등시킴')
}
