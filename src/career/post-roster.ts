import { postseasonRoster } from './club-news'
import { teamDisplayName } from '../data/teams'
import { canPlayAt } from '../sim/game'
import type { Position } from '../sim/types'
import type { CareerEvent } from './events'
import { merit } from './perf'
import { ROUND_KO, type Round } from './postseason'
import { rosterLines } from './roster-lines'
import { ACTIVE_SIZE, PITCHER_COUNT } from './rules'
import { clubKey, isPitcher, type World } from './world'

const FIELD: Exclude<Position, 'P' | 'DH'>[] = ['C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF']
const CATCHERS = 2

/**
 * 그 라운드의 포스트시즌 26인: 메이저 명단과 40인 명단의 AAA 선수 가운데 다치지 않은 선수에서 투수 13명(평가 순),
 * 야수 13명(포수 둘과 모든 수비 위치를 맡을 선수를 먼저, 나머지는 평가 순)을 고른다. 내 선수도 똑같이 견준다.
 */
export function pickPostRoster(world: World, teamId: string): string[] {
  const forty = new Set(world.forty[teamId])
  const all = [...world.clubs[clubKey(teamId, 'MLB')], ...world.clubs[clubKey(teamId, 'AAA')].filter(id => forty.has(id))]
    .filter(id => world.status[id].il === null && !(id === world.me.playerId && world.me.freeAgent))
  const pool = all.filter(id => { const st = world.status[id]; return !st.injury && !st.rehab })
  // 건강한 선수로 정원을 못 채우면 IL에 가지 않은(짧게 다친) 선수로 남은 자리를 채운다
  const spare = all.filter(id => !pool.includes(id))
  const value = new Map(all.map(id => [id, merit(world, id, 'MLB')]))
  const best = (ids: string[]) => [...ids].sort((a, b) => value.get(b)! - value.get(a)!)
  const arms = [...best(pool.filter(id => isPitcher(world, id))), ...best(spare.filter(id => isPitcher(world, id)))].slice(0, PITCHER_COUNT)
  const bats = best(pool.filter(id => !isPitcher(world, id))), picked: string[] = []
  const take = (id: string | undefined) => { if (id && !picked.includes(id)) picked.push(id) }
  for (let i = 0; i < CATCHERS; i++) take(bats.find(id => !picked.includes(id) && world.players[id].position === 'C'))
  for (const pos of FIELD) if (!picked.some(id => canPlayAt(world.players[id], pos))) take(bats.find(id => !picked.includes(id) && canPlayAt(world.players[id], pos)))
  for (const id of [...bats, ...best(spare.filter(id => !isPitcher(world, id)))]) if (picked.length < ACTIVE_SIZE - PITCHER_COUNT) take(id)
  return [...arms, ...picked]
}

/**
 * 라운드가 시작될 때: 살아남은 팀마다 26인을 다시 정해 메이저·AAA 명단을 맞춘다(부상자 명단의 선수는 그대로 둔다).
 * 내 팀이 나가면 명단 발표(합류·제외)를, 내 선수가 들거나 빠지면 그 소식을 돌려준다. 승강 면담은 열지 않는다(방침의 레벨도 따라 옮긴다).
 */
export function setPostRosters(world: World): CareerEvent[] {
  const st = world.postseason
  if (!st || st.round === 'done') return []
  const round = st.round as Round, me = world.me, events: CareerEvent[] = []
  const alive = new Set(st.series.filter(s => s.round === round && s.winner === null).flatMap(s => [s.high, s.low ?? '']).filter(Boolean))
  for (const team of alive) {
    const mlb = clubKey(team, 'MLB'), aaa = clubKey(team, 'AAA'), roster = pickPostRoster(world, team), keep = new Set(roster)
    const before = world.clubs[mlb].filter(id => world.status[id].il === null)
    const out = before.filter(id => !keep.has(id)), joined = roster.filter(id => !world.clubs[mlb].includes(id))
    world.clubs[mlb] = [...world.clubs[mlb].filter(id => !out.includes(id)), ...joined]
    world.clubs[aaa] = [...world.clubs[aaa].filter(id => !joined.includes(id)), ...out]
    if (joined.includes(me.playerId)) me.level = 'MLB'
    if (out.includes(me.playerId)) me.level = 'AAA'
    if (me.role && me.role.teamId === team) me.role.level = me.level
    if (team !== me.teamId) continue
    postseasonRoster(world, roster, ROUND_KO[round])
    const name = (id: string) => world.players[id].name
    const change = [joined.length ? `합류: ${joined.map(name).join(', ')}` : '', out.length ? `제외: ${out.map(name).join(', ')}` : ''].filter(Boolean).join(' · ')
    events.push({ kind: 'news', from: 'front', title: `${ROUND_KO[round]} 명단 발표`, roster: rosterLines(world, roster),
      text: `${teamDisplayName(team, 'MLB')} ${ROUND_KO[round]} 26인 명단을 발표했습니다${change ? ` (${change})` : ''}` })
    if (joined.includes(me.playerId)) events.push({ kind: 'promotion', from: 'front', text: `${ROUND_KO[round]} 명단에 합류해 메이저 선수단과 함께합니다` })
    if (out.includes(me.playerId)) events.push({ kind: 'demotion', from: 'front', text: `${ROUND_KO[round]} 명단에서 빠졌습니다. 선수단과 동행하며 다음 기회를 기다립니다` })
  }
  return events
}
