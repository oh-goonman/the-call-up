import { LEVELS, type Level } from '../data/teams'
import { REHAB_DAYS, REHAB_MIN_DAYS } from './rules'
import { clubKey, emptyStat, statOf, type ClubKey, type PlayerStatus, type StatLine, type World } from './world'

const below = (world: World, id: string): { from: ClubKey; to: ClubKey; low: Level; team: string } | null => {
  const from = Object.keys(world.clubs).find(k => world.clubs[k as ClubKey].includes(id)) as ClubKey | undefined
  if (!from) return null // 자유계약·은퇴 선수는 뛸 곳이 없다
  const [team, level] = from.split(':') as [string, Level], low = LEVELS[LEVELS.indexOf(level) - 1]
  return low ? { from, to: clubKey(team, low), low, team } : null
}

/** 부상 일수가 줄기 전에 하루 한 번: 재활을 하루 줄이고, 긴 부상은 표시해 둔다. 재활 중에 다시 다치면 재활은 끝난다 */
export function tickRehab(world: World, st: PlayerStatus): void {
  if (st.rehab && (--st.rehab <= 0 || st.injury || world.phase !== 'season')) delete st.rehab
  if (st.injury && st.injury.daysLeft >= REHAB_MIN_DAYS) st.injury.long = true
}

/** 긴 부상이 나은 날: 한 단계 아래에 재활 기간 안의 경기가 있으면 재활을 시작한다. 메이저 선수는 부상자 명단에 올랐을 때만 */
export function startRehab(world: World, id: string): void {
  const st = world.status[id]
  if (world.phase !== 'season') return
  const at = below(world, id)
  if (!at || (at.low === 'AAA' && !st.il)) return
  const days = REHAB_DAYS[world.players[id].position === 'P' ? 'pitcher' : 'hitter']
  if (world.schedule.slice(world.dayIndex + 1, world.dayIndex + 1 + days).some(d => d.games.some(g => g.level === at.low && (g.home === at.team || g.away === at.team)))) st.rehab = days
}

const moved = new WeakSet<World>()

/** 재활 중인 선수를 한 단계 아래 클럽에 잠깐 옮긴다(내 선수면 레벨도). 돌려주는 함수가 되돌린다 */
export function rehabDown(world: World): () => void {
  const ids = moved.has(world) || world.phase !== 'season' ? [] : Object.keys(world.status).filter(id => world.status[id].rehab)
  if (!ids.length) return () => {}
  moved.add(world)
  const level = world.me.level, clubs: [ClubKey, string[]][] = [], ils: [PlayerStatus, PlayerStatus['il']][] = []
  for (const id of ids) {
    const at = below(world, id), st = world.status[id]
    if (!at) continue
    clubs.push([at.from, world.clubs[at.from]], [at.to, world.clubs[at.to]])
    world.clubs[at.from] = world.clubs[at.from].filter(x => x !== id)
    world.clubs[at.to] = [...world.clubs[at.to], id]
    ils.push([st, st.il])
    st.il = null // 라인업은 IL 선수를 빼므로 경기 동안만 푼다
    if (id === world.me.playerId) world.me.level = at.low
  }
  return () => {
    for (const [key, list] of clubs.reverse()) world.clubs[key] = list
    for (const [st, il] of ils) st.il = il
    world.me.level = level
    moved.delete(world)
  }
}

export function withRehab<T>(world: World, fn: () => T): T {
  const back = rehabDown(world)
  try { return fn() } finally { back() }
}

/** 경기 기록을 쌓을 곳: 재활 경기는 시즌 기록 밖이고, 내 것만 따로 모은다 */
export function lineOf(world: World, id: string): StatLine {
  if (!world.status[id].rehab) return statOf(world, id)
  return id === world.me.playerId ? (world.me.rehabStat ??= emptyStat()) : emptyStat()
}
