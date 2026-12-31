import { LEVELS, TEAMS, type Level } from '../data/teams'
import { rotationOf } from './lineup'
import { futureMerit as merit } from './perf'
import { canSendDown, recallWait } from './roster'
import { clubKey, type SpotStart, type World } from './world'

/** 내려보낼 수 있는 불펜 보직. 셋업맨·클로저·스윙맨·롱릴리프·오프너는 두고 간다 */
const SPARE_ROLES = ['mopup', 'chase', 'middle', 'oneout']

const healthy = (world: World, id: string) => !world.status[id].injury && world.status[id].il === null && !world.status[id].rehab
const move = (from: string[], to: string[], id: string) => { from.splice(from.indexOf(id), 1); to.push(id) }

/** day에 경기가 있는데 쉰 선발도, 쉰 스윙맨·롱릴리프도 없는 클럽이면 아래 레벨 선발과 불펜 투수 하나를 맞바꾼다 */
function callFor(world: World, team: string, level: Level, day: number): SpotStart | null {
  const from = LEVELS[LEVELS.indexOf(level) - 1], key = clubKey(team, level)
  const club = world.clubs[key], below = world.clubs[clubKey(team, from)], roles = world.pen?.[key]?.roles ?? {}
  const rested = (id: string) => world.status[id].availableFromDay <= day
  if (rotationOf(world, club).some(p => rested(p.id))) return null
  if (club.some(id => (roles[id] === 'swing' || roles[id] === 'long') && healthy(world, id) && rested(id))) return null
  const mlb = level === 'MLB', myId = world.me.playerId
  const up = rotationOf(world, below).map(p => p.id)
    .filter(id => healthy(world, id) && rested(id) && !(id === myId && world.me.freeAgent)
      && (!mlb || (world.forty[team].includes(id) && recallWait(world, id) === 0 && !world.waivers.some(w => w.id === id))))
  const down = club.filter(id => id !== myId && SPARE_ROLES.includes(roles[id] ?? '') && healthy(world, id) && !world.status[id].rule5 && (!mlb || canSendDown(world, id).ok))
  if (!up.length || !down.length) return null
  const best = up.reduce((a, b) => (merit(world, b, level) > merit(world, a, level) ? b : a))
  const worst = down.reduce((a, b) => (merit(world, b, level) < merit(world, a, level) ? b : a))
  const lowKey = clubKey(team, from)
  const pens: SpotStart['pens'] = [[key, structuredClone(world.pen?.[key])], [lowKey, structuredClone(world.pen?.[lowKey])]]
  move(below, club, best); move(club, below, worst)
  return { team, from, to: level, up: best, down: worst, day, pens }
}

/** 하루를 마치며 내일 선발이 없는 클럽에 임시 선발을 올린다. 위 레벨부터 채워야 아래 레벨의 빈자리도 같이 본다. 옵션과 재콜업 대기는 쓰지 않는다 */
export function callSpotStarters(world: World): SpotStart[] {
  const day = world.dayIndex, games = world.schedule[day]?.games ?? []
  const calls: SpotStart[] = []
  for (const level of [...LEVELS].reverse()) {
    if (level === LEVELS[0]) continue
    for (const t of TEAMS) {
      if (!games.some(g => g.level === level && (g.home === t.id || g.away === t.id))) continue
      const call = callFor(world, t.id, level, day)
      if (call) calls.push(call)
    }
  }
  if (calls.length) world.spot = calls
  return calls
}

/** 임시 선발과 내려갔던 투수를 제자리로 돌린다. 그사이 다른 곳으로 옮겨진 선수는 그대로 둔다 */
export function returnSpotStarters(world: World): SpotStart[] {
  const calls = world.spot ?? []
  for (const c of [...calls].reverse()) {
    const top = world.clubs[clubKey(c.team, c.to)], low = world.clubs[clubKey(c.team, c.from)]
    if (top.includes(c.up)) move(top, low, c.up)
    if (low.includes(c.down)) move(low, top, c.down)
    // 하루 빠진 탓에 보직이 다시 섞이지 않게 되돌린다. 그사이 주간 배정이 새로 됐으면 새 것을 둔다
    for (const [key, saved] of c.pens) if (saved && world.pen?.[key]?.day === saved.day) world.pen[key] = saved
  }
  delete world.spot
  return calls
}
