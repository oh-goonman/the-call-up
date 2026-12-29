import type { Level } from '../data/teams'
import { canPlayAt, effectiveFielding } from '../sim/game'
import type { FieldPosition, Player } from '../sim/types'
import { hitterValue } from './overall'
import { evalBonus as perfBonus, recentBonus } from './perf'
import { absDay, persona } from './form'
import { createRng, hashSeed } from '../sim/rng'
import { LINEUP_FORM_WEIGHT } from './rules'
import { managerOf, type Era } from './staff'
import { clubKey, firstValue, type ClubKey, type World } from './world'

/**
 * 감독 성향(타순 결정)에 따른 타순. 칸마다 그 성향이 보는 능력으로 점수를 매겨, 중요한 칸부터 점수가 가장 높은 남은 선수를 앉힌다.
 * 점수는 모두 능력치 눈금(0~100 안팎)이다. 종합 타격 능력(hitterValue)은 돈이 아니라 타격·수비 능력치의 가중합이다.
 * 매주 모든 클럽의 타순을 다시 정해 world.order에 저장하고, 그날 나오는 선수는 저장된 순서대로 세운다.
 */
const ORDER_DAYS = 7
export const GUT = 3                // 감독마다 선수에게 갖는 호불호의 크기(점수)
const SLUMP_MIN = 2.5, SLUMP_SPAN = 2 // 타격감이 이만큼 나빠야(−5~5) 감독이 주중에 타순을 바꾼다: 인내심이 낮을수록 빨리 바꾼다
const SLOTS = 9
const COLD_RECENT = -1              // 최근 성적 점수(−4~4)가 이 이하면 새로 중심 타선(3~5번)에 올리지 않는다

/** 그 칸에서 이 타자의 점수 */
export function slotScore(era: Era, slot: number, p: Player): number {
  const b = p.bat, v = hitterValue(p), st = p.batStyles
  const clutch = st.s3 === 'clutch' ? 5 : 0, team = st.s3 === 'teamBatting' ? 5 : 0, runner = st.s1 === 'speedster' ? 5 : 0
  if (slot === 7 || slot === 8) return era === 'analytic' ? v * 0.7 + b.eye * 0.15 + b.power * 0.15 : b.fielding * 0.5 - v * 0.5 // 수비는 좋고 타격은 약한 쪽
  if (era === 'classic') {
    switch (slot) {
      case 1: return b.speed * 0.6 + b.eye * 0.2 + b.contact * 0.2 + runner
      case 2: return b.contact * 0.6 + b.speed * 0.3 + b.eye * 0.1 + team
      case 3: return b.contact * 0.8 + v * 0.2
      case 4: return b.power * 0.7 + v * 0.3
      case 5: return b.power * 0.5 + v * 0.5 + clutch
      case 6: return v
      default: return -v
    }
  }
  if (era === 'specialist') {
    switch (slot) {
      case 1: return b.speed * 0.5 + b.eye * 0.3 + b.contact * 0.2 + runner
      case 2: return b.contact * 0.6 + b.speed * 0.2 + b.eye * 0.2 + team
      case 3: return b.contact * 0.5 + b.power * 0.5
      case 4: return b.power * 0.5 + b.contact * 0.3 + v * 0.2 + clutch
      case 5: return b.power * 0.4 + b.contact * 0.3 + v * 0.3
      case 6: return v
      default: return -v
    }
  }
  switch (slot) {
    case 1: return b.eye * 0.5 + b.contact * 0.2 + b.power * 0.3
    case 2: return v
    case 3: return v * 0.7 + b.contact * 0.15 + b.power * 0.15
    case 4: return b.power * 0.8 + v * 0.2
    case 5: return b.power * 0.5 + b.eye * 0.5
    case 6: return v
    default: return b.eye * 0.5 + b.speed * 0.5 // 9번: 1번과 이어지는 출루·주루
  }
}

/** 중요한 칸부터 채우는 순서 */
const FILL: Record<Era, number[]> = {
  classic: [4, 3, 1, 5, 2, 6, 9, 7, 8],
  specialist: [4, 3, 1, 2, 5, 6, 9, 7, 8],
  analytic: [2, 4, 1, 5, 6, 3, 9, 7, 8],
}

/** 선수 9명을 칸별 점수로 1~9번에 앉힌다. fixed에 이미 정해진 칸이 있으면 그대로 두고 나머지만 채운다. 돌려주는 배열의 0번이 1번 타자 */
export function assignOrder(era: Era, players: Player[], extra: (p: Player, slot: number) => number = () => 0, fixed: (Player | undefined)[] = []): Player[] {
  const out: (Player | undefined)[] = Array.from({ length: SLOTS }, (_, i) => fixed[i])
  const left = players.filter(p => !out.includes(p))
  for (const slot of FILL[era]) {
    if (out[slot - 1] || !left.length) continue
    const best = left.reduce((a, b) => (slotScore(era, slot, b) + extra(b, slot) > slotScore(era, slot, a) + extra(a, slot) ? b : a))
    out[slot - 1] = best; left.splice(left.indexOf(best), 1)
  }
  return out.filter((p): p is Player => !!p)
}

/** 감독 개인의 호불호: 이 감독이 이 선수에게 갖는 변덕(−GUT~GUT). 감독과 선수가 같으면 늘 같다 */
export const gut = (world: World, teamId: string, id: string): number =>
  (createRng(hashSeed(world.seed, 'gut', teamId, managerOf(world, teamId).n, id)).next() * 2 - 1) * GUT

/** 지난주 같은 칸을 맡았으면 주는 가산점: 고집이 센 감독일수록 크다 */
const stickBonus = (world: World, teamId: string, prev: string[] | undefined) => {
  const firm = persona(world, 'manager', teamId).firm
  return (p: Player, slot: number) => (prev?.[slot - 1] === p.id ? 1 + 4 * firm : 0)
}

/** 최근 성적이 나쁜 선수가 새로 중심 타선에 오르지 못하게 하는 감점. prev(직전 타순)에서 이미 3~5번이던 선수와 직전 타순이 없을 때는 두지 않는다 */
export const noClimb = (world: World, prev: string[] | undefined) => (p: Player, slot: number) =>
  prev && slot >= 3 && slot <= 5 && ![2, 3, 4].includes(prev.indexOf(p.id)) && recentBonus(world, p.id) <= COLD_RECENT ? -100 : 0

/** 그 클럽의 주전 9명(몸 상태 좋은 타자 중 포지션별 최고 + 지명). 쉬는 날·연습은 보지 않는 근사치다 */
function regulars(world: World, ids: string[], level: Level): Player[] {
  const hit = ids.map(id => world.players[id]).filter(p => p.position !== 'P' && world.status[p.id].injury === null && world.status[p.id].il === null)
  const form = (p: Player) => hitterValue(p) + LINEUP_FORM_WEIGHT * perfBonus(world, p.id, level)
  const left = [...hit], out: Player[] = []
  for (const pos of ['C', 'SS', 'CF', '2B', '3B', 'RF', 'LF', '1B'] as FieldPosition[]) {
    const able = left.filter(p => canPlayAt(p, pos))
    const pool = able.length ? able : left
    if (!pool.length) break
    const best = pool.reduce((a, b) => (form(b) + 0.3 * effectiveFielding(b, pos) > form(a) + 0.3 * effectiveFielding(a, pos) ? b : a))
    out.push(best); left.splice(left.indexOf(best), 1)
  }
  if (left.length) out.push(left.reduce((a, b) => (form(b) > form(a) ? b : a)))
  return out
}

/** 모든 클럽의 타순을 다시 정한다(주 1회) */
function refreshOrder(world: World): void {
  const ord = (world.order ??= {})
  for (const key of Object.keys(world.clubs) as ClubKey[]) {
    const [teamId] = key.split(':'), level = key.split(':')[1] as Level
    const players = regulars(world, world.clubs[key], level)
    if (players.length < SLOTS) { delete ord[key]; continue }
    const era = managerOf(world, teamId).style.order
    const extra = stickBonus(world, teamId, ord[key]?.ids), cold = noClimb(world, ord[key]?.ids)
    const form = (p: Player) => LINEUP_FORM_WEIGHT * perfBonus(world, p.id, level)
    ord[key] = { year: world.year, day: world.dayIndex, ids: assignOrder(era, players, (p, s) => form(p) + extra(p, s) + cold(p, s) + gut(world, teamId, p.id)).map(p => p.id) }
  }
}

/** 시즌 중 그 주의 타순이 정해져 있게 한다(불펜 보직과 같은 때) */
export function ensureOrder(world: World): void {
  if (world.phase !== 'season') return
  const first = firstValue(world.order)
  if (!first || first.year !== world.year || (world.dayIndex % ORDER_DAYS === 0 && first.day !== world.dayIndex)) refreshOrder(world)
}

/** 이 명단(ids)의 저장된 타순. 없으면 undefined */
export function storedOrder(world: World, ids: string[]): string[] | undefined {
  for (const key of Object.keys(world.order ?? {}) as ClubKey[]) if (world.clubs[key] === ids) return world.order![key].ids
  return undefined
}

/**
 * 그날 나오는 9명의 타순. 저장된 타순에 있는 선수는 그 칸에 앉히고, 빈 칸은 성향의 칸별 점수로 채운다.
 * form은 그날 감독이 보는 컨디션 가산점(내 선수의 신뢰 가산 등).
 */
export const RETURN_DAYS = 3         // 부상 복귀 뒤 이 일수 동안은 하위 타선에서 시작한다
const SHAKE_SLOTS = [0, 1, 3]        // 연패 중 인내심 낮은 감독이 다시 짜는 칸: 1·2·4번

/** 최근 5경기 전패이거나 10경기 3승 이하 */
const losing = (last: string): boolean => /L{5}$/.test(last) || (last.length >= 10 && (last.match(/W/g)?.length ?? 0) <= 3)

export function orderToday<T extends { player: Player }>(world: World, teamId: string, spots: T[], stored: string[] | undefined, form: (p: Player) => number): T[] {
  const era = managerOf(world, teamId).style.order, post = world.phase === 'postseason', pers = persona(world, 'manager', teamId)
  const limit = SLUMP_MIN + SLUMP_SPAN * pers.patience + (post ? 1 : 0) // 큰 경기에는 웬만한 부진은 참는다
  const slump = (p: Player) => (world.status[p.id].form ?? 0) <= -limit // 인내심을 넘는 부진: 주중이라도 그 칸에서 내린다
  const returning = (p: Player) => { const r = world.status[p.id].returnDay; return r !== undefined && absDay(world) - r <= RETURN_DAYS }
  const mlb = world.clubs[clubKey(teamId, 'MLB')] ?? []
  const skid = !post && pers.patience < 0.4 && !!spots[0] && mlb.includes(spots[0].player.id) && losing(world.standings[clubKey(teamId, 'MLB')]?.last ?? '')
  const fixed: (Player | undefined)[] = []
  stored?.forEach((id, i) => { const s = spots.find(x => x.player.id === id); if (s && i < SLOTS) fixed[i] = s.player })
  const slumping = fixed.some((p, i) => p && i < 5 && slump(p)) // 상위 타선에 깊은 부진이 있으면 그 칸만 비우지 않고 다시 짠다(저장된 칸은 가산점으로 지킨다)
  const cold = noClimb(world, stored)
  const stick = stickBonus(world, teamId, stored), keep = post ? 2 : 1 // 큰 경기에는 지난주 칸을 더 지킨다
  const adj = (p: Player, slot: number) => form(p) + gut(world, teamId, p.id) + cold(p, slot)
    + (slump(p) ? (slot <= 5 ? -100 : 0) + 4 * (world.status[p.id].form ?? 0) : 0)
    + (slumping ? keep * stick(p, slot) : 0)
    + (skid && SHAKE_SLOTS.includes(slot - 1) ? (world.status[p.id].form ?? 0) : 0) // 연패 중에는 타격감 좋은 선수를 먼저 올린다
  const base = slumping ? [] : fixed.map((p, i) => (p && !returning(p) && !(skid && SHAKE_SLOTS.includes(i)) ? p : undefined))
  const back = spots.map(x => x.player).filter(returning), rest = spots.map(x => x.player).filter(p => !returning(p))
  const order = [...assignOrder(era, rest, adj, base), ...back] // 복귀 직후 선수는 나머지를 앞으로 당기고 맨 뒤(하위 타선)에 세운다
  return order.map(p => spots.find(s => s.player === p)!)
}
