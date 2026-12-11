import type { Level } from '../data/teams'
import { canPlayAt, effectiveFielding, type LineupSpot, type TeamGameSide } from '../sim/game'
import { defaultPlan } from '../sim/plan'
import type { FieldPosition, Player } from '../sim/types'
import { hitterValue, pitcherValue } from './overall'
import { DECLINED_BENCH_EVERY, ROTATION_SIZE } from './rules'
import { clubKey, type World } from './world'

export const REST_FATIGUE = 90
const FILL_ORDER: FieldPosition[] = ['C', 'SS', 'CF', '2B', '3B', 'RF', 'LF', '1B']
const BULLPEN_MAX = 9

const maxBy = <T>(xs: T[], f: (x: T) => number): T => xs.reduce((a, b) => (f(b) > f(a) ? b : a))
const sortBy = <T>(xs: T[], f: (x: T) => number): T[] => [...xs].sort((a, b) => f(b) - f(a))

export function buildSideFrom(world: World, ids: string[], teamId: string, day: number): TeamGameSide {
  const players = new Map(ids.map(id => [id, world.players[id]]))
  const st = (p: Player) => world.status[p.id]
  const injured = (p: Player) => st(p).injury !== null
  const all = ids.filter(id => world.status[id].il === null).map(id => world.players[id]) // IL 선수는 비상 배치에도 쓰지 않는다

  // ---- 야수: 쉰 선수 → 피로한 선수 → 부상자 순으로 9명 이상 후보를 모은다
  const hit = all.filter(p => p.position !== 'P')
  const healthy = hit.filter(p => !injured(p))
  const { me } = world
  const sitsMe = me.bench?.year === world.year && me.bench.club === clubKey(me.teamId, me.level) && teamId === me.teamId && day % DECLINED_BENCH_EVERY === 0
  let pool = healthy.filter(p => st(p).fatigue < REST_FATIGUE && !(sitsMe && p.id === me.playerId))
  if (pool.length < 9) pool = [...pool, ...sortBy(healthy.filter(p => !pool.includes(p)), p => -st(p).fatigue)]
  if (pool.length < 9) pool = [...pool, ...sortBy(hit.filter(injured), p => -st(p).injury!.daysLeft)]
  if (pool.length < 9) throw new Error(`야수가 9명 미만입니다: ${teamId}`)

  const left = [...pool]
  const taken = (p: Player) => left.splice(left.indexOf(p), 1)
  const placed: { player: Player; position: LineupSpot['position'] }[] = []
  for (const pos of FILL_ORDER) {
    const practiceDay = day % 7 === 0 // 연습 포지션은 이 날만 배치 후보가 된다
    const able = left.filter(p => canPlayAt(p, pos) || (practiceDay && st(p).practice.includes(pos)))
    const p = able.length ? maxBy(able, x => hitterValue(x) + 0.3 * effectiveFielding(x, pos)) : maxBy(left, x => x.posSkill?.[pos] ?? 0) // 비상 배치
    taken(p); placed.push({ player: p, position: pos })
  }
  const dh = maxBy(left, hitterValue); taken(dh); placed.push({ player: dh, position: 'DH' })

  const lead = maxBy(placed, s => s.player.bat.contact + s.player.bat.eye + s.player.bat.speed)
  const rest = sortBy(placed.filter(s => s !== lead), s => hitterValue(s.player))
  const lineup = [lead, rest[1], rest[0], ...rest.slice(2)]
  const used = new Set(lineup.map(s => s.player.id))
  const bench = [...healthy.filter(p => !used.has(p.id) && st(p).fatigue < REST_FATIGUE), ...healthy.filter(p => !used.has(p.id) && st(p).fatigue >= REST_FATIGUE)]

  // ---- 투수
  const pit = all.filter(p => p.position === 'P')
  const fit = pit.filter(p => !injured(p))
  const rotation = sortBy(fit, p => p.pitch!.stamina).slice(0, ROTATION_SIZE)
  const ready = rotation.filter(p => st(p).availableFromDay <= day)
  const starter = ready.length ? ready.reduce((a, b) => (st(b).lastStartDay < st(a).lastStartDay ? b : a))
    : fit.length ? fit.reduce((a, b) => (st(b).availableFromDay < st(a).availableFromDay ? b : a))
    : pit.reduce((a, b) => (st(b).injury!.daysLeft < st(a).injury!.daysLeft ? b : a))
  const bullpen = sortBy(fit.filter(p => !rotation.includes(p) && p !== starter && st(p).availableFromDay <= day), pitcherValue).slice(0, BULLPEN_MAX)

  const plan = defaultPlan({ lineupIds: lineup.map(s => s.player.id), benchIds: bench.map(p => p.id), availableRelieverIds: bullpen.map(p => p.id) }, players)
  return { teamId, lineup, bench, startingPitcher: starter, bullpen, plan }
}

/** order가 라인업 선수 id의 순열이면 그 순서로 타순만 바꾼 새 side를, 아니면 null을 돌려준다. */
export function reorderLineup(side: TeamGameSide, order: unknown): TeamGameSide | null {
  if (!Array.isArray(order) || order.length !== side.lineup.length) return null
  const byId = new Map(side.lineup.map(s => [s.player.id, s]))
  if (new Set(order).size !== order.length || !order.every(id => typeof id === 'string' && byId.has(id))) return null
  return { ...side, lineup: order.map(id => byId.get(id as string)!) }
}

export function buildSide(world: World, teamId: string, level: Level, day: number): TeamGameSide {
  return buildSideFrom(world, world.clubs[clubKey(teamId, level)], teamId, day)
}
