import type { Level } from '../data/teams'
import { canPlayAt, effectiveFielding } from '../sim/game'
import type { FieldPosition, Player } from '../sim/types'
import { hitterValue } from './overall'
import { mgrEval as perfBonus, recentBonus, levelOf } from './perf'
import { absDay, personaAt } from './form'
import { createRng, hashSeed } from '../sim/rng'
import { LINEUP_FORM_WEIGHT, PEN } from './rules'
import { managerOf, type Era } from './staff'
import { styleStrength } from './level-goals'
import { levelAt } from '../npc/state'
import { clubKey, firstValue, type ClubKey, type World } from './world'
import { stintLog } from './form'

/**
 * 감독 성향(타순 결정)에 따른 타순. 칸마다 그 성향이 보는 능력으로 점수를 매겨, 중요한 칸부터 점수가 가장 높은 남은 선수를 앉힌다.
 * 점수는 모두 능력치 눈금(0~100 안팎)이다. 종합 타격 능력(hitterValue)은 돈이 아니라 타격·수비 능력치의 가중합이다.
 * 타순 칸이 곧 타자 보직이다(리드오프·테이블세터·클린업트리오·하위 타선). 불펜 보직처럼 PEN.days마다 모든 클럽의 보직을 다시 정해 world.order에 저장하고,
 * 그날 나오는 선수는 자기 칸에 선다. 깊은 부진·부상 복귀·연패에 따른 조정은 그날 타순만 바꾸고 보직은 그대로다.
 */
export const GUT = 2                // 감독마다 선수에게 갖는 호불호의 크기(점수)
const SLUMP_MIN = 2.5, SLUMP_SPAN = 2 // 타격감이 이만큼 나빠야(−5~5) 감독이 주중에 타순을 바꾼다: 인내심이 낮을수록 빨리 바꾼다
const SLOTS = 9
export type BatRole = 'leadoff' | 'table' | 'core' | 'lower'
/** 타순 칸(0~8)의 보직 */
export const batRole = (i: number): BatRole => i === 0 ? 'leadoff' : i === 1 ? 'table' : i <= 4 ? 'core' : 'lower'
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
  analytic: [2, 4, 1, 5, 3, 6, 9, 7, 8], // 상위 보직(1~5번)을 6번보다 먼저 채워, 6번 경쟁에서 밀린 선수가 중심 타선을 받지 않게 한다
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
export const gut = (world: World, teamId: string, id: string, level: Level = levelAt(world, teamId)): number =>
  (createRng(hashSeed(world.seed, 'gut', teamId, managerOf(world, teamId, level).n, id, ...(level === 'MLB' ? [] : [level]))).next() * 2 - 1) * GUT

/** 그 선수의 지금 보직 칸(0~8). 부상으로 빠진 동안의 것은 away에 남는다. 없으면 -1 */
export const heldSlot = (entry: { ids: string[]; away?: Record<string, number> } | undefined, id: string): number => {
  const i = entry?.ids.indexOf(id) ?? -1
  return i >= 0 ? i : entry?.away?.[id] ?? -1
}

/** 내 타자의 지금 보직. 보직이 없으면 하위 타선으로 본다 */
export const myBatRole = (world: World): BatRole => {
  const i = heldSlot(world.order?.[clubKey(world.me.teamId, world.me.level)], world.me.playerId)
  return i < 0 ? 'lower' : batRole(i)
}

/** 지금 보직을 이어 맡으면 주는 가산점: 고집이 센 감독일수록 크다 */
const stickBonus = (world: World, teamId: string, level: Level, prev: { ids: string[]; away?: Record<string, number> } | undefined) => {
  const firm = personaAt(world, 'manager', teamId, level).firm
  return (p: Player, slot: number) => { const held = heldSlot(prev, p.id); return held >= 0 && batRole(held) === batRole(slot - 1) ? 1 + 4 * firm : 0 }
}

/** 최근 성적이 나쁜 선수가 새로 중심 타선에 오르지 못하게 하는 감점. 이미 중심 타선 보직인 선수와 직전 보직이 없을 때는 두지 않는다 */
const noClimb = (world: World, prev: { ids: string[]; away?: Record<string, number> } | undefined) => (p: Player, slot: number) =>
  prev && slot >= 3 && slot <= 5 && ![2, 3, 4].includes(heldSlot(prev, p.id)) && recentBonus(world, p.id) <= COLD_RECENT ? -100 : 0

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
  // 감독의 신뢰 등으로 실제로는 자주 선발인 내 선수는 보직을 받는다
  const me = hit.find(p => p.id === world.me.playerId)
  if (me && ids === world.clubs[clubKey(world.me.teamId, world.me.level)] && !out.includes(me) && regularStarter(world)) {
    const same = out.filter(p => p.position === me.position), pool = same.length ? same : out
    out[out.indexOf(pool.reduce((a, b) => (form(b) < form(a) ? b : a)))] = me
  }
  return out
}

/** 내 타자가 최근 10경기 중 절반 이상 선발이었나(5경기부터) */
const myStarts = (world: World) => stintLog(world).filter(e => !e.sat).slice(-10)
const regularStarter = (world: World): boolean => {
  const recent = myStarts(world)
  return recent.length >= 5 && recent.filter(e => e.started && e.slot).length * 2 >= recent.length
}

/** 모든 클럽의 타자 보직을 다시 정한다(PEN.days마다, 시즌 첫날). 부상으로 빠진 선수의 보직은 away에 기억한다 */
function refreshOrder(world: World): void {
  for (const key of Object.keys(world.clubs) as ClubKey[]) orderClub(world, key)
}

/** 한 클럽의 타자 보직을 다시 정한다 */
/** 그 클럽이 이번 주에 쓰는 타순 방식. 낮은 레벨일수록 감독 성향 대신 구단 공통(기본) 타순을 쓰는 주가 많다 */
function orderEra(world: World, teamId: string, level: Level): Era {
  const strength = styleStrength(world, level)
  if (strength < 1 && createRng(hashSeed(world.seed, 'orderStyle', teamId, level, world.year, Math.floor(world.dayIndex / 7))).next() >= strength) return 'classic'
  return managerOf(world, teamId, level).style.order
}

function orderClub(world: World, key: ClubKey): void {
  const ord = (world.order ??= {})
  const [teamId] = key.split(':'), level = key.split(':')[1] as Level
  const players = regulars(world, world.clubs[key], level)
  if (players.length < SLOTS) { delete ord[key]; return }
  const era = orderEra(world, teamId, level), prev = ord[key], club = new Set(world.clubs[key])
  const extra = stickBonus(world, teamId, level, prev), cold = noClimb(world, prev)
  const away: Record<string, number> = {}
  for (const id of [...Object.keys(prev?.away ?? {}), ...(prev?.ids ?? [])])
    if (club.has(id) && (world.status[id].injury !== null || world.status[id].il !== null)) away[id] = heldSlot(prev, id)
  const form = (p: Player) => LINEUP_FORM_WEIGHT * perfBonus(world, p.id, level)
  ord[key] = { year: world.year, day: world.dayIndex, ids: assignOrder(era, players, (p, s) => form(p) + extra(p, s) + cold(p, s) + gut(world, teamId, p.id, level)).map(p => p.id), ...(Object.keys(away).length && { away }) }
}

/**
 * 감독 면담에서 내 타자의 보직을 정한다. 돌려주는 값은 타순(1~9), 주전이 아니면 0.
 * 새로 온 클럽처럼 아직 보직이 없고 주전 9명에 들면 그 클럽의 타순을 다시 짠다.
 */
export function settleMyOrder(world: World): number {
  ensureOrder(world)
  const key = clubKey(world.me.teamId, world.me.level), id = world.me.playerId
  if (heldSlot(world.order?.[key], id) < 0 && regulars(world, world.clubs[key], world.me.level).some(p => p.id === id)) orderClub(world, key)
  return heldSlot(world.order?.[key], id) + 1
}

/**
 * 주중 보충: 클럽을 떠난 선수의 칸만 채우고 남은 선수의 보직은 그대로 둔다. 새로 와서 자주 선발인 내 선수는 가장 자주 선 칸의 보직을 받는다.
 * 부상·휴식은 그날 타순에서 대신 세울 뿐 보직을 바꾸지 않는다. 하루 시작·아침 일정·하루 끝에서만 부른다(patchPen과 같은 때).
 */
export function patchOrder(world: World): void {
  if (world.phase !== 'season' || !world.order) return
  const myKey = clubKey(world.me.teamId, world.me.level), myId = world.me.playerId
  const out = (id: string) => world.status[id].injury !== null || world.status[id].il !== null
  const cold = (id: string) => recentBonus(world, id) <= COLD_RECENT
  for (const [key, entry] of Object.entries(world.order) as [ClubKey, NonNullable<World['order']>[ClubKey]][]) {
    const club = new Set(world.clubs[key])
    if (entry.ids.some(id => !club.has(id))) {
      const spare = regulars(world, world.clubs[key], key.split(':')[1] as Level).map(p => p.id).filter(id => !entry.ids.includes(id))
      entry.ids = entry.ids.map((id, i) => {
        if (club.has(id)) return id
        const found = batRole(i) === 'core' ? spare.findIndex(x => !cold(x)) : 0
        return spare.splice(Math.max(0, found), 1)[0] ?? id
      })
    }
    // 부상에서 나은 선수는 원래 칸으로 돌아온다. 그 칸의 선수는 같은 자리 대체 선수(없으면 맨 뒤)가 빠진 칸으로 간다
    for (const [id, slot] of Object.entries(entry.away ?? {})) {
      if (!club.has(id)) { delete entry.away![id]; continue }
      if (out(id)) continue
      delete entry.away![id]
      if (entry.ids.includes(id)) continue
      const same = entry.ids.flatMap((x, i) => (world.players[x].position === world.players[id].position ? [i] : []))
      const drop = same.length ? Math.max(...same) : entry.ids.length - 1
      entry.ids[drop] = entry.ids[slot]; entry.ids[slot] = id
    }
    if (key !== myKey || !club.has(myId) || out(myId) || heldSlot(entry, myId) >= 0 || !regularStarter(world)) continue
    // 다친 선수의 칸은 비워 두고, 부진하면 중심 타선은 받지 않는다
    const starts = myStarts(world).flatMap(e => (e.started && e.slot ? [e.slot - 1] : []))
    const count = (i: number) => starts.filter(x => x === i).length
    const open = entry.ids.map((_, i) => i).filter(i => !out(entry.ids[i]) && !(batRole(i) === 'core' && cold(myId)))
    if (!open.length) continue
    const slot = open.reduce((a, b) => (count(b) >= count(a) ? b : a))
    if (!count(slot)) continue // 선 적 없는 칸은 빼앗지 않는다
    entry.ids = entry.ids.map((id, i) => (i === slot ? myId : id))
  }
}

/** 시즌 중 타자 보직이 정해져 있게 한다(불펜 보직과 같은 때) */
export function ensureOrder(world: World): void {
  if (world.phase !== 'season') return
  const first = firstValue(world.order)
  if (!first || first.year !== world.year || (world.dayIndex % PEN.days === 0 && first.day !== world.dayIndex)) refreshOrder(world)
}

/** 이 명단(ids)의 저장된 타순. 없으면 undefined */
export function storedOrder(world: World, ids: string[]): NonNullable<World['order']>[ClubKey] | undefined {
  for (const key of Object.keys(world.order ?? {}) as ClubKey[]) if (world.clubs[key] === ids) return world.order![key]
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

export type SlotCause = { code: 'return' | 'own' | 'cover' | 'skid' | 'vacant' | 'request' | 'other'; who?: string }

/** cause를 넘기면 내 타자가 옮겨진 까닭을 옮기는 자리에서 적는다. 화면 설명에만 쓴다 */
export function orderToday<T extends { player: Player }>(world: World, teamId: string, spots: T[], entry: { ids: string[]; away?: Record<string, number> } | undefined, form: (p: Player) => number, cause?: SlotCause): T[] {
  const myId = world.me.playerId
  /** out은 내려가고 in은 그 자리에 올라간다 */
  const note = (out: Player, into?: Player) => {
    if (!cause) return
    if (out.id === myId) cause.code = 'own'
    else if (into?.id === myId) Object.assign(cause, { code: 'cover', who: out.id })
  }
  const level = spots[0] ? levelOf(world, spots[0].player.id) : levelAt(world, teamId)
  const era = orderEra(world, teamId, level), post = world.phase === 'postseason', pers = personaAt(world, 'manager', teamId, level)
  const limit = SLUMP_MIN + SLUMP_SPAN * pers.patience + (post ? 1 : 0) // 큰 경기에는 웬만한 부진은 참는다
  const slump = (p: Player) => (world.status[p.id].form ?? 0) <= -limit // 인내심을 넘는 부진: 주중이라도 그 칸에서 내린다
  const returning = (p: Player) => { const r = world.status[p.id].returnDay; return r !== undefined && absDay(world) - r <= RETURN_DAYS }
  const mlb = world.clubs[clubKey(teamId, 'MLB')] ?? []
  const skid = !post && pers.patience < 0.4 && !!spots[0] && mlb.includes(spots[0].player.id) && losing(world.standings[clubKey(teamId, 'MLB')]?.last ?? '')
  const fixed: (Player | undefined)[] = []
  entry?.ids.forEach((id, i) => { const s = spots.find(x => x.player.id === id); if (s && i < SLOTS) fixed[i] = s.player })
  // 부상에서 돌아온 선수처럼 칸에 없지만 보직이 남은 선수는 그 칸이 비어 있으면 앉는다
  for (const x of spots) { const i = entry?.away?.[x.player.id]; if (i !== undefined && !fixed[i] && !fixed.includes(x.player)) fixed[i] = x.player }
  const cold = noClimb(world, entry), stick = stickBonus(world, teamId, level, entry)
  const adj = (p: Player, slot: number) => form(p) + gut(world, teamId, p.id, level) + cold(p, slot) + stick(p, slot) * (post ? 2 : 1) // 큰 경기에는 보직을 더 지킨다
    + (slump(p) ? (slot <= 5 ? -100 : 0) + 4 * (world.status[p.id].form ?? 0) : 0)
    + (skid && SHAKE_SLOTS.includes(slot - 1) ? (world.status[p.id].form ?? 0) : 0) // 연패 중에는 타격감 좋은 선수를 먼저 올린다
  // 인내심을 넘게 부진한 상위 타선은 그날만 하위 타선의 가장 어울리는 선수와 자리를 바꾼다. 나머지는 제 칸을 지킨다
  for (let i = 0; i < 5; i++) {
    const p = fixed[i]
    if (!p || !slump(p)) continue
    const able = [5, 6, 7, 8].filter(j => fixed[j] && !slump(fixed[j]!) && !returning(fixed[j]!) && cold(fixed[j]!, i + 1) === 0)
    const value = (j: number) => slotScore(era, i + 1, fixed[j]!) + adj(fixed[j]!, i + 1)
    if (!able.length) { note(p); fixed[i] = undefined; continue }
    const j = able.reduce((a, b) => (value(b) > value(a) ? b : a))
    note(p, fixed[j])
    fixed[i] = fixed[j]; fixed[j] = p
  }
  const base = fixed.map((p, i) => (p && !returning(p) && !(skid && SHAKE_SLOTS.includes(i)) ? p : undefined))
  const back = spots.map(x => x.player).filter(returning), rest = spots.map(x => x.player).filter(p => !returning(p))
  const order = [...assignOrder(era, rest, adj, base), ...back] // 복귀 직후 선수는 나머지를 앞으로 당기고 맨 뒤(하위 타선)에 세운다
  // 빈칸이 중심 타선 하나뿐이라 부진한 선수가 앉았으면 그날만 하위 타선 선수와 바꾼다
  for (let i = 2; i <= 4; i++) {
    const p = order[i]
    if (!p || !cold(p, i + 1)) continue
    const able = [5, 6, 7, 8].filter(j => order[j] && !slump(order[j]) && !returning(order[j]) && !cold(order[j], i + 1))
    if (!able.length) continue
    const value = (j: number) => slotScore(era, i + 1, order[j]) + adj(order[j], i + 1)
    const j = able.reduce((a, b) => (value(b) > value(a) ? b : a))
    note(p, order[j])
    order[i] = order[j]; order[j] = p
  }
  const at = order.findIndex(p => p.id === myId)
  if (cause && at >= 0) {
    const owner = entry?.ids[at]
    if (back.some(p => p.id === myId)) cause.code = 'return'
    else if (cause.code === 'other' && skid && (SHAKE_SLOTS.includes(at) || SHAKE_SLOTS.includes(heldSlot(entry, myId)))) cause.code = 'skid'
    else if (cause.code === 'other' && owner && owner !== myId && !spots.some(s => s.player.id === owner)) Object.assign(cause, { code: 'vacant', who: owner })
  }
  return order.map(p => spots.find(s => s.player === p)!)
}
