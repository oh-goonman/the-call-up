import { TEAMS, type Nationality } from '../../data/teams'
import { generatePlayer } from '../generate'
import { overall } from '../overall'
import { perfBonus } from '../perf'
import { HITTER_SLOTS, INTL, PITCHER_COUNT } from '../rules'
import { freshStatus, worldRng, type World } from '../world'
import type { Position } from '../../sim/types'

export type Tournament = 'wbc' | 'premier12'

/** 지금 비시즌 주에 열려야 하는 대회. 이미 만든 대회는 다시 열지 않는다 */
export function dueTournament(world: World): Tournament | null {
  if (world.phase !== 'offseason') return null
  const held = (from: number) => (world.year - from) % INTL.every === 0
  const kind: Tournament | null = world.offseasonWeek === INTL.premier12Week && held(INTL.premier12From) ? 'premier12'
    : world.offseasonWeek === INTL.wbcWeek && held(INTL.wbcFrom) ? 'wbc' : null
  return kind && world.intlDone !== `${world.year}:${kind}` ? kind : null
}

export const nationsFor = (mine: Nationality): Nationality[] =>
  INTL.nations.includes(mine) ? [...INTL.nations] : [...INTL.nations.slice(0, -1), mine]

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
  for (const nation of nationsFor(world.players[world.me.playerId].nationality)) {
    const left = pool.filter(p => p.nationality === nation)
    const take = (position: Position) => {
      const i = left.findIndex(p => p.position === position)
      return i < 0 ? temp(nation, position) : left.splice(i, 1)[0].id
    }
    rosters[nation] = [...HITTER_SLOTS.map(take), ...Array.from({ length: PITCHER_COUNT }, () => take('P'))]
  }
  return { rosters, temps }
}
