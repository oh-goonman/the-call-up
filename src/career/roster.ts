import { LEVELS, TEAMS } from '../data/teams'
import { overall } from './overall'
import { ACTIVE_SIZE, OPTION_MINOR_DAYS, OPTION_YEARS, ROSTER_FORTY, SERVICE_DAYS_PER_YEAR } from './rules'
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

/** 정규시즌 하루 끝: MLB 클럽(IL 포함) 선수는 서비스 일수, 40인의 마이너 선수는 마이너 일수를 센다. */
export function accrueDay(world: World): void {
  for (const t of TEAMS) {
    const f = new Set(world.forty[t.id])
    for (const lv of LEVELS) for (const id of world.clubs[clubKey(t.id, lv)]) {
      const st = world.status[id]
      if (lv === 'MLB') { if (st.seasonMlbDays < SERVICE_DAYS_PER_YEAR) { st.mlbDays++; st.seasonMlbDays++ } }
      else if (f.has(id)) st.minorDays++
    }
  }
}

/** 시즌 끝: 마이너 20일 이상인 40인 선수의 옵션을 소진하고 시즌 누적값을 0으로 되돌린다. */
export function settleSeason(world: World): void {
  // shortcut: 시즌 끝 시점의 40인 소속만 보고 옵션을 판정(시즌 중 입·퇴단 이력 무시), 이력별 판정이 필요해지면 일별 기록으로 교체
  for (const t of TEAMS) for (const id of world.forty[t.id]) {
    const st = world.status[id]
    if (st.minorDays >= OPTION_MINOR_DAYS) st.optionsUsed = Math.min(OPTION_YEARS, st.optionsUsed + 1)
  }
  for (const st of Object.values(world.status)) { st.seasonMlbDays = 0; st.minorDays = 0 }
}
