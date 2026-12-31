import type { Level } from '../data/teams'
import { ensureOrder } from './batting-order'
import type { PitchRating, Player } from '../sim/types'
import { openerInclined, rotationOf } from './lineup'
import { mgrPerf as perfBonus, statAt } from './perf'
import { earnedRuns } from '../sim/game'
import { PEN, ROTATION_SIZE } from './rules'
import { absDay } from './form'
import { managerOf } from './staff'
import { clubKey, firstValue, isPitcher, type ClubKey, type PenRole, type PenWhy, type World } from './world'

/** 보직별로 능력치를 보는 비중(합 1). 원포인트·오프너는 체력을 거의 보지 않고, 스윙맨·롱릴리프는 체력이 중심이다 */
const FIT: Record<PenRole, Partial<Record<PitchRating, number>>> = {
  closer: { stuff: 0.45, velocity: 0.25, movement: 0.15, control: 0.08, command: 0.07 },
  setup: { stuff: 0.35, control: 0.12, command: 0.13, velocity: 0.2, movement: 0.2 },
  middle: { stuff: 0.25, control: 0.12, command: 0.13, velocity: 0.25, movement: 0.25 },
  chase: { stuff: 0.25, control: 0.12, command: 0.13, velocity: 0.25, movement: 0.25 },
  mopup: { stuff: 0.25, control: 0.12, command: 0.13, velocity: 0.25, movement: 0.25 },
  oneout: { stuff: 0.4, velocity: 0.3, movement: 0.3 },
  opener: { stuff: 0.4, velocity: 0.3, control: 0.1, command: 0.1, stamina: 0.1 },
  swing: { stamina: 0.35, control: 0.12, command: 0.13, movement: 0.2, stuff: 0.2 },
  long: { stamina: 0.45, control: 0.15, command: 0.15, movement: 0.15, stuff: 0.1 },
}

const fit = (p: Player, role: PenRole): number =>
  (Object.entries(FIT[role]) as [PitchRating, number][]).reduce((sum, [r, w]) => sum + w * p.pitch![r], 0)
  + (role === 'oneout' && p.throws === 'L' ? PEN.leftBonus : 0)

/** 올 시즌 성적(−4~4)을 능력 척도로 옮긴 값. 클로저는 세이브 성공률도 본다 */
function perf(world: World, p: Player, role: PenRole): number {
  let x = perfBonus(world, p.id) * PEN.perfWeight
  if (role === 'closer') {
    const line = statAt(world, p.id)?.pitch, chances = line ? line.sv + (line.bs ?? 0) : 0
    if (line && chances >= PEN.saveChances) x += (line.sv / chances - PEN.saveRate) * PEN.saveSwing
  }
  return x
}

/** 보직을 맡을 투수: 로테이션 밖의 건강한 투수(id 순) */
function penPool(world: World, key: ClubKey): string[] {
  const ids = world.clubs[key] ?? [], rotation = new Set(rotationOf(world, ids).map(p => p.id))
  return ids.filter(id => isPitcher(world, id) && !rotation.has(id) && !world.status[id].injury && world.status[id].il === null).sort()
}

/** 이 클럽 투수들의 보직. prev는 지난 배정이고, 같은 보직을 계속 맡을 때 sticky만큼 가산점을 줘 매주 뒤집히지 않게 한다 */
export function assignPen(world: World, key: ClubKey, prev: Record<string, PenRole> = {}, sticky: number = PEN.sticky): Record<string, PenRole> {
  const team = key.slice(0, key.indexOf(':'))
  const rotation = new Set(rotationOf(world, world.clubs[key] ?? []).map(p => p.id))
  const pool = penPool(world, key).map(id => world.players[id])
  const n = pool.length, left = new Set(pool), roles: Record<string, PenRole> = {}
  // worst면 가장 못한 선수를 고른다. 어느 쪽이든 지난 보직을 이어 맡는 쪽에 가산점이 간다
  const score = (p: Player, role: PenRole, worst: boolean) => (worst ? -1 : 1) * (fit(p, role) + perf(world, p, role)) + (prev[p.id] === role ? sticky : 0)
  const take = (role: PenRole, count: number, worst = false) => {
    for (let i = 0; i < count && left.size; i++) {
      let pick: Player | undefined, best = 0
      for (const p of left) { const s = score(p, role, worst); if (!pick || s > best) { pick = p; best = s } } // 같으면 id가 앞선 선수
      roles[pick!.id] = role; left.delete(pick!)
    }
  }
  // 오프너는 선발이 모자라거나 감독 성향이 그럴 때만 쓴다
  const opener = n >= PEN.openerMinRelievers && (rotation.size < ROTATION_SIZE || openerInclined(world, team, key.split(':')[1] as Level))
  const era = managerOf(world, team, key.split(':')[1] as Level).style.pitching
  const roleful = era !== 'classic' // 전통형 감독은 마무리·롱릴리프 말고는 중간계투로 쓴다
  take('closer', 1)
  if (roleful) take('setup', Math.min(2, Math.max(0, n - 1)))
  if (opener) take('opener', 1)
  if (roleful && n >= 6) take('swing', 1)
  if (n >= 5) take('long', 1)
  if (roleful && n >= 7) take('oneout', 1)
  if (roleful && n >= 8) take('chase', 1)
  if (roleful && n >= 9) take('mopup', 1, true) // 불펜이 8명이면 중간계투를 남기고, 큰 점수차는 롱릴리프·스윙맨이 받는다
  for (const p of left) roles[p.id] = 'middle'
  return roles
}

type PenState = NonNullable<World['pen']>[ClubKey]
/** 부상 복귀 사다리: 낮은 중요도부터 원래 보직까지 한 단계씩 오른다. 여기 없는 보직(롱릴리프·스윙맨 등)은 바로 돌아간다 */
const LADDER: PenRole[] = ['chase', 'middle', 'setup', 'closer']

/**
 * 보직을 새로 정한 뒤 부상 복귀를 반영한다. 다쳐서 빠진 보직 투수는 원래 보직을 기억해 두고(away),
 * 돌아오면 추격조부터 PEN.rampApps번 등판할 때마다 한 단계씩 올려 원래 보직에 닿으면 멈춘다(ramp). 정원이 찬 자리에 올라가면 대신 맡던 투수와 맞바꾼다.
 * reasons는 이번에 보직이 바뀐 까닭이고, 보직이 그대로인 선수는 지난 까닭을 잇는다.
 */
function withReturns(world: World, key: ClubKey, old: PenState | undefined, next: PenState, reasons: Record<string, PenWhy> = {}): PenState {
  const ids = new Set(world.clubs[key] ?? []), away = { ...old?.away }, ramp = { ...old?.ramp }
  for (const [id, role] of Object.entries(old?.roles ?? {})) {
    const st = world.status[id]
    if (ids.has(id) && !(id in next.roles) && (st.injury || st.il !== null)) away[id] = ramp[id]?.goal ?? role
  }
  for (const id of Object.keys(away)) {
    if (!ids.has(id)) { delete away[id]; continue }
    if (!(id in next.roles)) continue // 아직 빠져 있다
    const goal = away[id]; delete away[id]
    if (LADDER.indexOf(goal) > 0) ramp[id] = { goal, apps: 0, seen: world.status[id].lastPitchDay, ...totals(world, id) }
  }
  const roles = { ...next.roles }
  for (const [id, r] of Object.entries(ramp)) {
    if (!(id in roles) || !ids.has(id)) { delete ramp[id]; continue }
    const last = world.status[id].lastPitchDay
    if (last !== undefined && last !== r.seen) {
      // 복귀 등판의 결과: 무자책이면 한 걸음, 1자책이라도 1이닝 이상 막았으면 그대로, 더 나쁘면 한 단계만큼 뒤로(감을 더 잡는다)
      const now = totals(world, id), outs = now.outs - (r.outs ?? now.outs), er = now.er - (r.er ?? now.er)
      r.apps = er === 0 ? r.apps + 1 : er === 1 && outs >= 3 ? r.apps : Math.max(0, r.apps - PEN.rampApps)
      Object.assign(r, { seen: last }, now)
    }
    const top = LADDER.indexOf(r.goal), rung = LADDER[Math.min(top, Math.floor(r.apps / PEN.rampApps))]
    const was = roles[id], before = old?.roles[id]
    if (was !== rung) {
      // 자리를 맞바꾼다: 그 단계를 맡던 투수가 내가 비운 보직을 받는다. 비운 자리가 클로저인데 맞바꿀 투수가 없으면 셋업맨이 올라간다
      const at = Object.keys(roles).filter(x => x !== id && roles[x] === rung)
      const holder = at.length ? worstAt(world, at, rung) : was === 'closer' ? Object.keys(roles).find(x => x !== id && roles[x] === 'setup') : undefined
      const full = rung === 'closer' || (rung === 'setup' && at.length >= 2)
      if (holder && (full || was === 'closer' || was === 'setup')) { roles[holder] = was; reasons[holder] = 'returned' }
      roles[id] = rung
    }
    if (before !== rung) reasons[id] = before === undefined ? 'rehabStart' : rung === r.goal ? 'rehabDone' : PEN_RANK[rung] < PEN_RANK[before] ? 'rehabUp' : 'rehabDown'
    if (rung === r.goal) delete ramp[id]
  }
  const why: Record<string, PenWhy> = {}
  for (const [id, role] of Object.entries(roles)) {
    const reason = old?.roles[id] === role ? old.why?.[id] : reasons[id]
    if (reason) why[id] = reason
  }
  const { away: _a, ramp: _r, why: _w, ...rest } = next // 비었으면 옛 기록이 남지 않게 뺀다
  return { ...rest, roles, ...(Object.keys(away).length && { away }), ...(Object.keys(ramp).length && { ramp }), ...(Object.keys(why).length && { why }) }
}

const value = (world: World, id: string, role: PenRole) => fit(world.players[id], role) + perf(world, world.players[id], role)
const worstAt = (world: World, ids: string[], role: PenRole) => ids.reduce((a, b) => (value(world, b, role) < value(world, a, role) ? b : a))

/**
 * 시즌 중 보직 맞바꿈: 맡던 투수가 부진하고, 아래 보직의 투수가 좋으면서 그 자리에 더 어울릴 때만 바꾼다.
 * done(빈 자리를 채우며 옮겼거나 부상에서 돌아오는 중인 투수)은 빼고, 한 번에 한 투수는 한 번만 옮긴다.
 */
function swapPen(world: World, roles: Record<string, PenRole>, done: Set<string>): Record<string, PenWhy> {
  const why: Record<string, PenWhy> = {}, score = (id: string) => perf(world, world.players[id], roles[id])
  for (const h of Object.keys(roles).sort((a, b) => PEN_RANK[roles[a]] - PEN_RANK[roles[b]])) {
    if (done.has(h) || score(h) > -PEN.swap) continue
    const role = roles[h]
    const up = Object.keys(roles).filter(c => c !== h && !done.has(c) && PEN_RANK[roles[c]] > PEN_RANK[role] && score(c) >= PEN.swap && value(world, c, role) > value(world, h, role))
    if (!up.length) continue
    const c = up.reduce((a, b) => (value(world, b, role) > value(world, a, role) ? b : a))
    roles[h] = roles[c]; roles[c] = role
    why[c] = 'won'; why[h] = 'lost'
    done.add(c); done.add(h)
  }
  return why
}

/** 지금 레벨의 시즌 누적 아웃·자책점(복귀 등판 하나의 결과를 차이로 가린다) */
const totals = (world: World, id: string) => { const p = world.stats[id]?.pitch; return { outs: p?.outs ?? 0, er: p ? earnedRuns(p) : 0 } }

/** 모든 클럽의 보직을 다시 정한다(PEN.days마다, 시즌 첫날). 옛 저장은 처음 부를 때 채운다 */
export function refreshPen(world: World): void {
  const pen = (world.pen ??= {})
  for (const key of Object.keys(world.clubs) as ClubKey[]) {
    const old = pen[key], prev = old?.roles
    // 시즌 중에는 지난 보직을 지키고 빈 자리를 채운 뒤 맞바꿀 자리만 본다. 새 시즌은 처음부터 다시 정하고 부상 복귀 기록도 잇지 않는다
    const season = old?.year === world.year
    const roles = assignPen(world, key, prev, season ? PEN.keep : PEN.sticky)
    const fresh = { year: world.year, day: world.dayIndex, roles, prev: prev ?? {} }
    if (!season) { pen[key] = fresh; continue }
    const done = new Set([...Object.keys(old.ramp ?? {}), ...Object.keys(old.away ?? {}), ...Object.keys(roles).filter(id => old.roles[id] && old.roles[id] !== roles[id])])
    const reasons = swapPen(world, roles, done)
    pen[key] = withReturns(world, key, old, fresh, reasons)
  }
}

/**
 * 주중에 명단이 바뀐 클럽(승격·강등·이적·부상으로 보직 없는 불펜 투수가 생겼거나 보직을 가진 투수가 빠졌다)의 보직을 바로 고친다.
 * 남은 투수는 보직을 지키고 빈 자리만 채운다(클로저가 빠지면 가장 어울리는 투수가 올라가고 그 자리를 다시 채운다). 주간 평가 날짜는 그대로 둔다.
 * 하루 시작·아침 일정·하루 끝에서만 부른다: 라인업을 짤 때마다 부르면 느리고, 경기 동안의 임시 이동(더블헤더 추가 인원·재활)에 보직이 흔들린다.
 */
export function patchPen(world: World): void {
  if (world.phase !== 'season' || !world.pen) return
  for (const [key, cur] of Object.entries(world.pen) as [ClubKey, NonNullable<World['pen']>[ClubKey]][]) {
    const pool = penPool(world, key)
    const same = pool.length === Object.keys(cur.roles).length && pool.every(id => id in cur.roles)
    if (same && !cur.ramp) continue
    world.pen[key] = withReturns(world, key, cur, same ? cur : { ...cur, roles: assignPen(world, key, cur.roles, PEN.keep) })
  }
}

/** 시즌 중 그 주의 보직이 정해져 있게 한다. 아침 일정이 라인업을 먼저 짜는 날에도 하루 진행과 같은 보직을 쓰도록, 라인업을 짜기 전에도 부른다 */
export function ensurePen(world: World): void {
  if (world.phase !== 'season') return
  ensureOrder(world) // 타순도 같은 때에 다시 정한다
  const first = firstValue(world.pen)
  if (!first || first.year !== world.year || (world.dayIndex % PEN.days === 0 && first.day !== world.dayIndex)) refreshPen(world)
}

const penRoleOf = (world: World, id: string, key: ClubKey): PenRole | undefined => world.pen?.[key]?.roles[id]
/** 내 투수의 지금 보직. 불펜이 아니거나 아직 정해지지 않았으면 undefined */
export const myPenRole = (world: World): PenRole | undefined => penRoleOf(world, world.me.playerId, clubKey(world.me.teamId, world.me.level))

export const PEN_NAME: Record<PenRole, string> = { closer: '클로저', setup: '셋업맨', middle: '중간계투', oneout: '원포인트', swing: '스윙맨', long: '롱릴리프', opener: '오프너', chase: '추격조', mopup: '패전조' }
/** 중요한 순서(0이 가장 중요). 보직이 바뀐 것이 올라간 것인지 내려간 것인지 가린다 */
export const PEN_RANK: Record<PenRole, number> = { closer: 0, setup: 1, oneout: 2, middle: 2, chase: 3, opener: 3, swing: 3, long: 4, mopup: 5 }

/** 감독에게 요청해 바꿔 맡은 보직(기간 안일 때만) */
export function requestedPenRole(world: World): PenRole | undefined {
  const set = world.me.usage?.bullpen
  return set && world.me.usage?.club === clubKey(world.me.teamId, world.me.level) && set.until >= absDay(world) ? set.role : undefined
}

/** 보직 이름에 '(으)로'를 붙인다(받침이 있으면 '으로', ㄹ 받침이나 없으면 '로') */
export const roTo = (role: PenRole): string => {
  const name = PEN_NAME[role], c = name.charCodeAt(name.length - 1) - 0xAC00
  return `${name}${c % 28 && c % 28 !== 8 ? '으로' : '로'}`
}

/** 이 보직에 내 투수가 클럽의 비로테이션 투수 가운데 몇 번째로 어울리는가(0부터). 주간 배정과 같은 점수(능력 적합도+성적)로 본다 */
export function penFit(world: World, role: PenRole): { rank: number; size: number } {
  const me = world.me, key = clubKey(me.teamId, me.level), ids = world.clubs[key] ?? []
  const rotation = new Set(rotationOf(world, ids).map(p => p.id))
  const pool = ids.filter(id => isPitcher(world, id) && !rotation.has(id) && !world.status[id].injury && world.status[id].il === null).map(id => world.players[id])
  const mine = world.players[me.playerId], value = (p: Player) => fit(p, role) + perf(world, p, role)
  return { rank: pool.filter(p => p.id !== mine.id && value(p) > value(mine)).length, size: pool.length }
}
