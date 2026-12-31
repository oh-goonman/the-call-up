import { NAMES } from '../data/names'
import type { Level, Nationality } from '../data/teams'
import { createRng, hashSeed, pick } from '../sim/rng'
import type { World } from '../career/world'

export type NpcRole = 'manager' | 'coach' | 'medical' | 'front' | 'media' | 'agent' | 'analyst'
export type NpcState = { name: string; trust: number; memory: string[] }   // trust 0~100, memory 최대 10개
export const ROLE_KO: Record<NpcRole, string> = { manager: '감독', coach: '코치', medical: '메디컬', front: '프런트', media: '기자', agent: '에이전트', analyst: '분석팀' }
const MEMORY_MAX = 10, SENTENCE_MAX = 60

/** 감독과 코치는 레벨마다 다르다. 내 구단은 내가 있는 레벨이 기본이고 다른 구단은 메이저다 */
export type Seat = 'manager' | 'coach'
export const levelAt = (world: World, teamId: string): Level => (teamId === world.me.teamId ? world.me.level : 'MLB')
export const staffKey = (teamId: string, role: Seat, level: Level): string => (level === 'MLB' ? `${teamId}:${role}` : `${teamId}:${role}:${level}`)
export const managerKey = (teamId: string, level: Level): string => staffKey(teamId, 'manager', level)

const fresh = (world: World, teamId: string, ...seed: string[]): NpcState => {
  const rng = createRng(hashSeed(world.seed, 'npc', teamId, ...seed))
  // 대표팀 감독은 그 나라, 윈터리그 감독은 그 리그의 나라 이름
  const names = NAMES[teamId.startsWith('intl-') ? teamId.slice(5) as Nationality : teamId.startsWith('dom-') ? 'DOM' : teamId.startsWith('ven-') ? 'VEN' : 'USA']
  return { name: `${pick(rng, names.first)} ${pick(rng, names.last)}`, trust: 50, memory: [] }
}

/** 화면에 보여 주기만 하는 대회 팀의 감독·코치. 감독 LLM이 만든 사람이 있으면 그 사람이고, 없어도 저장에 넣지 않는다(같은 이름이 정해진다) */
export const peekStaff = (world: World, teamId: string, role: Seat): NpcState => world.npcs[staffKey(teamId, role, 'MLB')] ?? fresh(world, teamId, role)

/**
 * 내 레벨의 감독·코치를 만난다. 같은 구단에서 레벨을 옮겨 처음 만나는 사람에게는 직전 사람의 신뢰가 절반 전해지고, 전에 만난 사람은 그때 그대로다.
 * 레벨별로 나뉘기 전의 저장에서 마이너에 있으면, 그때까지의 사람(이름·신뢰·기억)이 지금 레벨에 남고 메이저에는 새 사람이 선다.
 */
function mySeat(world: World, role: Seat, teamId: string): NpcState {
  const { me } = world, at = `${role}At` as const, key = staffKey(teamId, role, me.level), base = staffKey(teamId, role, 'MLB')
  if (me[at] === key && world.npcs[key]) return world.npcs[key]
  if (!world.npcs[key]) {
    const prev = me[at]?.startsWith(base) ? world.npcs[me[at]] : undefined, old = world.npcs[base]
    if (!me[at] && key !== base && old && (old.trust !== 50 || old.memory.length)) {
      world.npcs[key] = old; world.npcs[base] = fresh(world, teamId, role, 'MLB')
    } else {
      const next = fresh(world, teamId, role, ...(key === base ? [] : [me.level]))
      if (prev) next.trust = 50 + (prev.trust - 50) / 2
      world.npcs[key] = next
    }
  }
  me[at] = key
  return world.npcs[key]
}

/** 그 팀(기본: 내 소속 팀)의 그 역할 NPC. 처음 부르면 이름을 정해 world.npcs에 넣는다. 월드 난수는 쓰지 않는다.
 *  에이전트는 팀과 무관하게 하나(key `agent`)이고 이름은 내 에이전트를 따른다. level은 감독·코치에게만 쓴다. */
export function npcOf(world: World, role: NpcRole, teamId = world.me.teamId, level?: Level): NpcState {
  if (role === 'agent') {
    const n = (world.npcs.agent ??= { name: '', trust: 50, memory: [] })
    n.name = world.me.agent.name
    return n
  }
  if (role !== 'manager' && role !== 'coach') return (world.npcs[`${teamId}:${role}`] ??= fresh(world, teamId, role))
  const at = level ?? levelAt(world, teamId)
  if (teamId === world.me.teamId && at === world.me.level) return mySeat(world, role, teamId)
  return (world.npcs[staffKey(teamId, role, at)] ??= fresh(world, teamId, role, ...(at === 'MLB' ? [] : [at])))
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
