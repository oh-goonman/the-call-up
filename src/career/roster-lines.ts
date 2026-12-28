import { leagueOf } from './intl/leagues'
import { LEVELS, TEAMS, teamDisplayName, type Nationality } from '../data/teams'
import { overall } from './overall'
import { posKo } from './rules'
import { clubKey, type World } from './world'

export type RosterLine = { name: string; position: string; age: number; ovr: number; team: string; status: string; me: boolean }

// 게임에는 다른 리그가 없어, 빈자리를 채운 임시 선수를 자국 리그 선수로 적는다
const HOME_LEAGUE: Partial<Record<Nationality, string>> = { KOR: 'KBO', JPN: 'NPB', TPE: 'CPBL' }

/** 명단 발표와 대표팀·AFL 선수단 화면에 쓰는 줄. 지금 값을 적어 두므로 임시 선수를 지운 뒤에도 읽힌다. */
export function rosterLines(world: World, ids: string[]): RosterLine[] {
  const temps = new Set(world.intl?.temps)
  const club = new Map<string, string>()
  for (const t of TEAMS) for (const l of LEVELS) for (const id of world.clubs[clubKey(t.id, l)] ?? []) club.set(id, teamDisplayName(t.id, l))
  return ids.map(id => {
    const p = world.players[id], me = id === world.me.playerId
    const own = me && world.me.freeAgent ? undefined : club.get(id)
    return {
      name: p.name, position: posKo(p.position), age: p.age, ovr: Math.round(overall(p)),
      team: temps.has(id) ? leagueOf(world, id) ?? HOME_LEAGUE[p.nationality] ?? '해외 리그' : own ?? '무소속', status: world.status[id].injury ? '부상' : '', me,
    }
  })
}
