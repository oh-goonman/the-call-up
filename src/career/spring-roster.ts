/** 스프링캠프의 말소·호출과 개막 26인 */
import { aflBonus } from './afl'
import { LEVELS } from '../data/teams'
import type { Position } from '../sim/types'
import { futureMerit as merit, springScore } from './perf'
import { mayRefuse, optionsLeft, removeFromForty } from './roster'
import { ACTIVE_SIZE, CORE_SLOTS, IL_LONG_DAYS, IL_MIN_DAYS, INFIELD, OFFSEASON, OUTFIELD, PITCHER_COUNT, ROSTER_FORTY } from './rules'
import { isPitcher, clubKey, type ClubKey, type World } from './world'

const locked = (world: World, id: string) => !!world.status[id].rule5 || !!world.status[id].contract?.noDemotion

/** 캠프 경쟁의 평가: 능력치 + 지난 시즌 성적(±4) + 올봄 시범경기 성적(±4, 표본이 모자라면 0) */
export function campValue(world: World, id: string): number {
  const s = world.me.camp?.stats[id]
  return merit(world, id, 'MLB') + (id === world.me.playerId ? aflBonus(world) : 0) + (s ? springScore(isPitcher(world, id), s) : 0)
}

/** 시범경기 하루 뒤의 말소와 호출. 첫 주는 그대로 두고, 그 뒤로 남은 날에 고르게 나눠 campKeep명까지 줄인다. 다친 선수가 생기면 말소한 선수 중 가장 나은 선수를 부른다 */
export function cutCampDay(world: World): { cut: string[]; recalled: string[] } {
  const camp = world.me.camp!, out = { cut: [] as string[], recalled: [] as string[] }
  const g = world.me.campDay ?? 0, week = world.offseasonWeek - OFFSEASON.camp
  const hurt = (camp.hurt ??= [])
  for (const id of camp.list) {
    if (!world.status[id].injury || hurt.includes(id)) continue
    hurt.push(id)
    const back = camp.cut.filter(x => isPitcher(world, x) === isPitcher(world, id) && !world.status[x].injury)
      .sort((a, b) => campValue(world, b) - campValue(world, a))[0]
    if (!back) continue
    camp.cut.splice(camp.cut.indexOf(back), 1); camp.list.push(back); out.recalled.push(back)
  }
  if (week < 1) return out
  const all = [...camp.list, ...camp.cut]
  const targetP = Math.min(17, Math.max(PITCHER_COUNT, Math.round(OFFSEASON.campKeep * all.filter(id => isPitcher(world, id)).length / all.length)))
  const daysLeft = (OFFSEASON.weeks - world.offseasonWeek) * OFFSEASON.springGames - g
  const healthy = () => camp.list.filter(id => !world.status[id].injury)
  let n = Math.ceil(Math.max(0, healthy().length - OFFSEASON.campKeep) / Math.max(1, daysLeft))
  while (n-- > 0) {
    const now = healthy(), P = now.filter(id => isPitcher(world, id)), H = now.filter(id => !isPitcher(world, id))
    const need = (pos: Position) => CORE_SLOTS.filter(x => x === pos).length
    const spare = (id: string) => isPitcher(world, id) || H.filter(x => world.players[x].position === world.players[id].position).length > need(world.players[id].position)
    const groups = P.length - targetP >= H.length - (OFFSEASON.campKeep - targetP) ? [P, H] : [H, P]
    let low: string | undefined
    for (const group of groups) {
      low = group.length > PITCHER_COUNT ? group.filter(id => !locked(world, id) && spare(id)).sort((a, b) => campValue(world, a) - campValue(world, b) || (a < b ? -1 : 1))[0] : undefined
      if (low) break
    }
    if (!low) break
    camp.list.splice(camp.list.indexOf(low), 1); camp.cut.push(low); out.cut.push(low)
  }
  return out
}

/** ids에서 투수 13명과, 필수 자리를 채운 야수 13명을 고른다. keep은 평가와 상관없이 먼저 넣는다 */
export function pickActive(world: World, ids: string[], value: (id: string) => number, keep: (id: string) => boolean = id => locked(world, id)): string[] {
  const sorted = [...ids].sort((a, b) => Number(keep(b)) - Number(keep(a)) || value(b) - value(a) || (a < b ? -1 : 1))
  const pitchers = sorted.filter(id => isPitcher(world, id)).slice(0, PITCHER_COUNT)
  const left = sorted.filter(id => !isPitcher(world, id))
  const hitters = left.filter(keep).slice(0, ACTIVE_SIZE - PITCHER_COUNT)
  for (const id of hitters) left.splice(left.indexOf(id), 1)
  const open = [...hitters]
  for (const slot of [...CORE_SLOTS, INFIELD, OUTFIELD]) {
    const fits = (id: string) => (Array.isArray(slot) ? slot : [slot]).includes(world.players[id].position)
    const have = open.findIndex(fits)
    if (have >= 0) { open.splice(have, 1); continue }
    const at = left.findIndex(fits)
    if (at >= 0 && hitters.length < ACTIVE_SIZE - PITCHER_COUNT) hitters.push(...left.splice(at, 1))
  }
  return [...pitchers, ...hitters, ...left.slice(0, ACTIVE_SIZE - PITCHER_COUNT - hitters.length)]
}

const seatOf = (world: World, teamId: string, id: string): ClubKey => LEVELS.map(l => clubKey(teamId, l)).find(k => world.clubs[k].includes(id))!

/** 같은 구단 두 선수의 자리를 바꾼다. 내 선수면 레벨도 따라간다 */
function swapSeats(world: World, teamId: string, a: string, b: string): void {
  const ka = seatOf(world, teamId, a), kb = seatOf(world, teamId, b)
  const i = world.clubs[ka].indexOf(a), j = world.clubs[kb].indexOf(b)
  world.clubs[ka][i] = b; world.clubs[kb][j] = a
  const moved = world.me.playerId === a ? kb : world.me.playerId === b ? ka : null
  if (moved) { world.me.level = moved.slice(moved.indexOf(':') + 1) as typeof world.me.level; world.me.pendingConsent = null }
}

/** 40인에서 빼고 웨이버에 올린다. 청구는 AAA끼리 바꾸므로 AAA에 앉힌다 */
function waive(world: World, teamId: string, id: string, active: string[], value: (id: string) => number): void {
  removeFromForty(world, teamId, id)
  const aaa = world.clubs[clubKey(teamId, 'AAA')]
  if (!aaa.includes(id)) {
    const to = aaa.filter(x => x !== world.me.playerId && !active.includes(x) && !world.waivers.some(w => w.id === x) && isPitcher(world, x) === isPitcher(world, id) && !world.forty[teamId].includes(x))
      .sort((a, b) => value(a) - value(b))[0]
    if (to) swapSeats(world, teamId, id, to)
    else return // shortcut: AAA에 바꿀 자리가 없으면 40인에서만 빼고 그 레벨에 둔다
  }
  if (!world.waivers.some(w => w.id === id)) world.waivers.push({ id, teamId, sinceDay: world.dayIndex })
}

/** 고른 26명을 메이저 클럽에 앉히고 40인을 맞춘다. 밀려난 40인은 옵션으로 남고, 옵션이 없으면 DFA.
 *  40인이 꽉 차면 장기 부상자를 60일 IL로 돌리고, 없으면 가장 낮은 선수를 DFA한다 */
export function setActive(world: World, teamId: string, active: string[], value: (id: string) => number): void {
  const mlb = world.clubs[clubKey(teamId, 'MLB')], forty = () => world.forty[teamId], me = world.me.playerId
  const out = mlb.filter(id => !active.includes(id) && world.status[id].il === null)
  for (const id of active.filter(x => !mlb.includes(x))) {
    const same = out.filter(x => mlb.includes(x) && isPitcher(world, x) === isPitcher(world, id))
    const at = same.find(x => world.players[x].position === world.players[id].position) ?? same.sort((a, b) => value(a) - value(b))[0]
    if (at) swapSeats(world, teamId, id, at)
  }
  for (const id of active) {
    if (forty().includes(id)) continue
    if (forty().length >= ROSTER_FORTY) {
      const rest = forty().filter(x => !active.includes(x) && x !== me)
      const long = rest.find(x => (world.status[x].injury?.daysLeft ?? 0) >= IL_LONG_DAYS && !world.status[x].il)
      if (long) {
        removeFromForty(world, teamId, long)
        const key = seatOf(world, teamId, long)
        world.clubs[key].splice(world.clubs[key].indexOf(long), 1); world.clubs[clubKey(teamId, 'MLB')].push(long)
        world.status[long].il = { sinceDay: 0, minDays: IL_MIN_DAYS[isPitcher(world, long) ? 'pitcher' : 'hitter'], long: true }
      } else waive(world, teamId, rest.sort((a, b) => value(a) - value(b))[0], active, value)
    }
    forty().push(id)
  }
  for (const id of out) if (!active.includes(id) && forty().includes(id) && (optionsLeft(world.status[id]) <= 0 || mayRefuse(world.status[id]))) waive(world, teamId, id, active, value)
}
