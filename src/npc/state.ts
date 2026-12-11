import { NAMES } from '../data/names'
import { createRng, hashSeed, pick } from '../sim/rng'
import type { World } from '../career/world'

export type NpcRole = 'manager' | 'coach' | 'medical' | 'front' | 'media'
export type NpcState = { name: string; trust: number; memory: string[] }   // trust 0~100, memory 최대 10개
export const ROLE_KO: Record<NpcRole, string> = { manager: '감독', coach: '코치', medical: '메디컬', front: '프런트', media: '기자' }
const MEMORY_MAX = 10, SENTENCE_MAX = 60

/** 그 팀(기본: 내 소속 팀)의 그 역할 NPC. 처음 부르면 이름을 정해 world.npcs에 넣는다. 월드 난수는 쓰지 않는다. */
export function npcOf(world: World, role: NpcRole, teamId = world.me.teamId): NpcState {
  const key = `${teamId}:${role}`
  return (world.npcs[key] ??= (() => {
    const rng = createRng(hashSeed(world.seed, 'npc', teamId, role))
    return { name: `${pick(rng, NAMES.USA.first)} ${pick(rng, NAMES.USA.last)}`, trust: 50, memory: [] }
  })())
}

export function adjustTrust(world: World, role: NpcRole, delta: number, teamId = world.me.teamId): void {
  const n = npcOf(world, role, teamId)
  n.trust = Math.min(100, Math.max(0, n.trust + delta))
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
