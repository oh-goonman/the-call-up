import { NAMES } from '../data/names'
import type { Level, Nationality } from '../data/teams'
import { createRng, hashSeed, pick } from '../sim/rng'
import type { World } from '../career/world'

export type NpcRole = 'manager' | 'coach' | 'medical' | 'front' | 'media' | 'agent' | 'analyst'
export type NpcState = { name: string; trust: number; memory: string[] }   // trust 0~100, memory 최대 10개
export const ROLE_KO: Record<NpcRole, string> = { manager: '감독', coach: '코치', medical: '메디컬', front: '프런트', media: '기자', agent: '에이전트', analyst: '분석팀' }
const MEMORY_MAX = 10, SENTENCE_MAX = 60

/** 감독은 레벨마다 다르다. 내 구단은 내가 있는 레벨이 기본이고 다른 구단은 메이저다 */
export const levelAt = (world: World, teamId: string): Level => (teamId === world.me.teamId ? world.me.level : 'MLB')
export const managerKey = (teamId: string, level: Level): string => (level === 'MLB' ? `${teamId}:manager` : `${teamId}:manager:${level}`)

const fresh = (world: World, teamId: string, ...seed: string[]): NpcState => {
  const rng = createRng(hashSeed(world.seed, 'npc', teamId, ...seed))
  const names = NAMES[teamId.startsWith('intl-') ? teamId.slice(5) as Nationality : 'USA'] // 대표팀 감독은 그 나라 이름
  return { name: `${pick(rng, names.first)} ${pick(rng, names.last)}`, trust: 50, memory: [] }
}

/**
 * 내 레벨의 감독을 만난다. 같은 구단에서 레벨을 옮겨 처음 만나는 감독에게는 직전 감독의 신뢰가 절반 전해지고, 전에 만난 감독은 그때 그대로다.
 * 레벨별 감독이 없던 저장에서 마이너에 있으면, 그때까지의 감독(이름·신뢰·기억)이 지금 레벨의 감독이 되고 메이저에는 새 감독이 선다.
 */
function myManager(world: World, teamId: string): NpcState {
  const { me } = world, key = managerKey(teamId, me.level), base = managerKey(teamId, 'MLB')
  if (me.managerAt === key && world.npcs[key]) return world.npcs[key]
  if (!world.npcs[key]) {
    const prev = me.managerAt?.startsWith(`${base}`) ? world.npcs[me.managerAt] : undefined, old = world.npcs[base]
    if (!me.managerAt && key !== base && old && (old.trust !== 50 || old.memory.length)) {
      world.npcs[key] = old; world.npcs[base] = fresh(world, teamId, 'manager', 'MLB')
    } else {
      const next = fresh(world, teamId, 'manager', ...(key === base ? [] : [me.level]))
      if (prev) next.trust = 50 + (prev.trust - 50) / 2
      world.npcs[key] = next
    }
  }
  me.managerAt = key
  return world.npcs[key]
}

/** 그 팀(기본: 내 소속 팀)의 그 역할 NPC. 처음 부르면 이름을 정해 world.npcs에 넣는다. 월드 난수는 쓰지 않는다.
 *  에이전트는 팀과 무관하게 하나(key `agent`)이고 이름은 내 에이전트를 따른다. level은 감독에게만 쓴다. */
export function npcOf(world: World, role: NpcRole, teamId = world.me.teamId, level?: Level): NpcState {
  if (role === 'agent') {
    const n = (world.npcs.agent ??= { name: '', trust: 50, memory: [] })
    n.name = world.me.agent.name
    return n
  }
  if (role !== 'manager') return (world.npcs[`${teamId}:${role}`] ??= fresh(world, teamId, role))
  const at = level ?? levelAt(world, teamId)
  if (teamId === world.me.teamId && at === world.me.level) return myManager(world, teamId)
  return (world.npcs[managerKey(teamId, at)] ??= fresh(world, teamId, 'manager', ...(at === 'MLB' ? [] : [at])))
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
