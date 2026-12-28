import { TEAMS, type Nationality } from '../../data/teams'
import { generatePlayer } from '../generate'
import { overall } from '../overall'
import { perfBonus } from '../perf'
import { HITTER_SLOTS, INTL, PITCHER_COUNT } from '../rules'
import { createRng, hashSeed } from '../../sim/rng'
import { freshStatus, worldRng, type World } from '../world'
import type { Position } from '../../sim/types'

export type Tournament = 'wbc' | 'premier12'
export const TOURNAMENT_KO: Record<Tournament, string> = { wbc: 'WBC', premier12: '프리미어12' }

/** 지금 비시즌 주에 열려야 하는 대회. 이미 만든 대회는 다시 열지 않는다 */
export function dueTournament(world: World): Tournament | null {
  if (world.phase !== 'offseason') return null
  const held = (from: number) => (world.year - from) % INTL.every === 0
  const kind: Tournament | null = world.offseasonWeek === INTL.premier12Week && held(INTL.premier12From) ? 'premier12'
    : world.offseasonWeek === INTL.wbcWeek && held(INTL.wbcFrom) ? 'wbc' : null
  return kind && world.intlDone !== `${world.year}:${kind}` ? kind : null
}

export function nationsFor(mine: Nationality, kind: Tournament): Nationality[] {
  const list = INTL.nations[kind]
  return list.includes(mine) ? [...list] : [...list.slice(0, -1), mine]
}

/** 구단이 내 선수의 차출을 거부하는 이유. 뽑히지 않았거나 소속이 없으면 null. 같은 대회에는 늘 같은 답이다.
 *  프리미어12는 40인 명단을 아예 보내지 않고, WBC는 나이나 최근 긴 부상이 있으면 일부를 막는다(실제로는 보험 거절). */
export function clubRefusal(world: World, kind: Tournament): string | null {
  const me = world.me, p = world.players[me.playerId]
  if (me.retired || me.freeAgent || !world.intl) return null
  const picked = world.intl.rosters[p.nationality] ?? []
  if (kind === 'premier12') {
    // 40인은 선발에서 이미 빠졌다. 뽑힐 만한 실력이었을 때만 알린다
    const value = (id: string) => overall(world.players[id]) + perfBonus(world, id)
    const rivals = picked.filter(id => world.players[id].position === p.position)
    return world.forty[me.teamId].includes(p.id) && !world.status[p.id].injury && rivals.some(id => value(p.id) > value(id))
      ? '40인 명단 선수는 프리미어12에 보내지 않습니다' : null
  }
  if (!picked.includes(p.id)) return null
  const why = me.longInjury !== undefined && me.longInjury >= world.year - 1 ? '지난 긴 부상 때문에' : p.age >= INTL.blockAge ? `${p.age}세라는 나이 때문에` : null
  return why && createRng(hashSeed(world.seed, 'clubBlock', world.year, kind)).next() < INTL.clubBlock ? why : null
}

/** 나라별 대표 로스터. 모자란 자리는 임시 선수를 만들어 채우고 temps에 적는다(대회가 끝나면 지운다). */
export function selectRosters(world: World, kind: Tournament): { rosters: Partial<Record<Nationality, string[]>>; temps: string[] } {
  const banned = new Set(kind === 'premier12' ? TEAMS.flatMap(t => world.forty[t.id]) : [])
  if (world.me.retired) banned.add(world.me.playerId)
  const value = new Map(Object.values(world.players)
    .filter(p => !banned.has(p.id) && !world.status[p.id].injury)
    .map(p => [p.id, overall(p) + perfBonus(world, p.id)]))
  const pool = [...value.keys()].sort((a, b) => value.get(b)! - value.get(a)! || (a < b ? -1 : 1)).map(id => world.players[id])

  const rng = worldRng(world), usedNames = new Set(Object.values(world.players).map(p => p.name))
  const temps: string[] = []
  const temp = (nationality: Nationality, position: Position): string => {
    const p = generatePlayer(rng, { level: 'AA', position, nationality, usedNames })
    let id = p.id, n = 1
    while (world.players[id]) id = `${p.id}-${n++}`
    world.players[id] = { ...p, id }; world.status[id] = freshStatus(); temps.push(id)
    return id
  }
  const rosters: Partial<Record<Nationality, string[]>> = {}
  for (const nation of nationsFor(world.players[world.me.playerId].nationality, kind)) {
    const left = pool.filter(p => p.nationality === nation)
    const take = (position: Position) => {
      const i = left.findIndex(p => p.position === position)
      return i < 0 ? temp(nation, position) : left.splice(i, 1)[0].id
    }
    rosters[nation] = [...HITTER_SLOTS.map(take), ...Array.from({ length: PITCHER_COUNT }, () => take('P'))]
  }
  return { rosters, temps }
}
