import { TEAMS } from '../data/teams'
import type { AwardResult } from './awards'
import { PPI_MAX_AGE, ROOKIE_MAX_DAYS } from './rules'
import { clubKey, clubOf, type World } from './world'

/** 개막 시점에 부른다: MLB 명단의 신인 유망주에게 지금 팀을 표시한다. */
export function markPpi(world: World): void {
  for (const st of Object.values(world.status)) delete st.ppi
  for (const t of TEAMS) for (const id of world.clubs[clubKey(t.id, 'MLB')]) {
    const st = world.status[id]
    if (st.mlbSeasons === 0 && st.mlbDays <= ROOKIE_MAX_DAYS && world.players[id].age <= PPI_MAX_AGE) st.ppi = t.id
  }
}

/** 표시된 선수가 같은 팀에서 신인왕·MVP·사이영상을 받으면 지명권 1장(선수당 1장). 받은 팀 id를 돌려준다. */
export function awardPpi(world: World, results: AwardResult[]): string[] {
  const teams: string[] = []
  for (const id of results.flatMap(r => [r.roy, r.mvp, r.cyYoung])) {
    const st = world.status[id]
    if (!st?.ppi || clubOf(world, id).split(':')[0] !== st.ppi) continue
    world.extraPicks.push({ teamId: st.ppi, kind: 'ppi' })
    teams.push(st.ppi)
    delete st.ppi
  }
  return teams
}
