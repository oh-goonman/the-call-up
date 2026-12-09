import { LEVELS, TEAMS } from '../data/teams'
import { overall } from './overall'
import { ACTIVE_SIZE, OPTION_YEARS, ROSTER_FORTY, SERVICE_DAYS_PER_YEAR } from './rules'
import { clubKey, type PlayerStatus, type World } from './world'

export const serviceYears = (st: PlayerStatus): number => Math.floor(st.mlbDays / SERVICE_DAYS_PER_YEAR)
export const optionsLeft = (st: PlayerStatus): number => OPTION_YEARS - st.optionsUsed

export const isActiveMlb = (world: World, id: string): boolean =>
  world.status[id].il === null && TEAMS.some(t => world.clubs[clubKey(t.id, 'MLB')].includes(id))

/** 40인에 넣는다. 꽉 찼으면 (MLB 클럽 소속 아님·내 선수 아님·overall 최저, 동률은 id 오름차순) 선수를 빼고 그 id를 돌려준다. */
export function addToForty(world: World, teamId: string, id: string): string | null {
  const f = world.forty[teamId]
  if (f.includes(id)) return null
  let out: string | null = null
  if (f.length >= ROSTER_FORTY) {
    const mlb = new Set(world.clubs[clubKey(teamId, 'MLB')])
    const cands = f.filter(x => !mlb.has(x) && x !== world.me.playerId)
      .sort((a, b) => overall(world.players[a]) - overall(world.players[b]) || (a < b ? -1 : 1))
    if (!cands.length) throw new Error(`40인에서 뺄 선수가 없습니다: ${teamId}`)
    out = cands[0]
    f.splice(f.indexOf(out), 1)
  }
  f.push(id)
  return out
}

export function removeFromForty(world: World, teamId: string, id: string): void {
  const f = world.forty[teamId], i = f.indexOf(id)
  if (i >= 0) f.splice(i, 1)
}

/** 명단 불변식 위반 목록. 비어 있어야 정상. */
export function rosterProblems(world: World): string[] {
  const out: string[] = []
  const seen = new Map<string, string>()
  for (const t of TEAMS) {
    const f = world.forty[t.id]
    if (f.length > ROSTER_FORTY) out.push(`${t.id}: 40인 명단이 ${f.length}명`)
    if (new Set(f).size !== f.length) out.push(`${t.id}: 40인 명단에 중복`)
    for (const id of f) if (!world.players[id]) out.push(`${t.id}: 40인 명단에 없는 선수 ${id}`)
    for (const lv of LEVELS) for (const id of world.clubs[clubKey(t.id, lv)]) {
      const prev = seen.get(id)
      if (prev) out.push(`${id}: 한 클럽에만 있어야 함 (${prev}, ${clubKey(t.id, lv)})`)
      seen.set(id, clubKey(t.id, lv))
    }
    const mlb = world.clubs[clubKey(t.id, 'MLB')]
    const active = mlb.filter(id => world.status[id]?.il === null)
    for (const id of active) if (!f.includes(id)) out.push(`${t.id}: MLB 선수 ${id}가 40인에 없음`)
    if (active.length !== ACTIVE_SIZE) out.push(`${t.id}: MLB 현역이 ${active.length}명`)
    for (const id of mlb) if (world.status[id]?.il?.long && f.includes(id)) out.push(`${t.id}: 60일 IL 선수 ${id}가 40인에 있음`)
  }
  return out
}
