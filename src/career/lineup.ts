import { parseFallTeam } from './fall-leagues'
import type { WinterTerms } from './winter'
import { WEAR, wearOf } from './wear'
import { LEVELS, type Level } from '../data/teams'
import { penStreak } from './status'
import { inMinorPost } from './minor-post'
import { createRng, hashSeed } from '../sim/rng'
import { canPlayAt, effectiveFielding, type LineupSpot, type TeamGameSide } from '../sim/game'
import { BENCH } from '../sim/bench'
import { defaultPlan, validatePlan, type GamePlan, type PlanRoster } from '../sim/plan'
import { ELIGIBLE_SKILL, type FieldPosition, type Player, type Position } from '../sim/types'
import { GOAL_POS } from './goal'
import { absDay, clubLog } from './form'
import { careerValue, levelOf, managerView, mgrEval as perfBonus } from './perf'
import { activeRole } from './role'
import { aimToday, developing, expectedShare, outlook, readiness, turnDue } from './level-goals'
import { hitterValue, overall, pitcherValue } from './overall'
import { ensurePen } from './pen'
import { managerOf, type Era } from './staff'
import { batRole, heldSlot, orderToday, storedOrder, type SlotCause } from './batting-order'
import { slotReason } from './slot-reason'
import { AFL, DEV_OPS, PEN, DECLINED_BENCH_EVERY, WINTER, GAME_SKILL_CAP, LEVEL_GOALS, MY_TURN, ROTATION_SIZE, TRUST_BONUS_MAX, LINEUP_FORM_WEIGHT, REST, REST_PLAN, CALL_PITCH_SPAN } from './rules'
import { clubKey, type ClubKey, type PenRole, type UsageMod, type World } from './world'
import { isObj } from '../util'
import { managerKey } from '../npc/state'

export const REST_FATIGUE = 90
const FILL_ORDER: FieldPosition[] = ['C', 'SS', 'CF', '2B', '3B', 'RF', 'LF', '1B']
const BULLPEN_MAX = 9
const DEV_PEN_MIN = 6   // 연투를 아끼고도 남아야 하는 불펜 투수 수
const PEN_FLOOR = 6     // 경기에 적어도 이만큼은 불펜에 둔다
/** 리드 중인 후반에 수비가 약한 주전을 바꿀 교체표: 같은 자리를 볼 수 있는 벤치 선수가 수비 능력치로 gap 이상 앞설 때. 한 경기 최대 2명 */
function defenseTable(lineup: LineupSpot[], bench: Player[], gap: number): { outId: string; inId: string }[] {
  const used = new Set<string>(), out: { outId: string; inId: string; d: number }[] = []
  const spots = lineup.filter(s => s.position !== 'DH').map(s => {
    const cand = bench.filter(b => canPlayAt(b, s.position)).sort((x, y) => effectiveFielding(y, s.position) - effectiveFielding(x, s.position))[0]
    return { s, cand, d: cand ? effectiveFielding(cand, s.position) - effectiveFielding(s.player, s.position) : -1 }
  }).filter(x => x.cand && x.d >= gap).sort((a, b) => b.d - a.d)
  for (const x of spots) { if (out.length >= 2) break; if (used.has(x.cand.id)) continue; used.add(x.cand.id); out.push({ outId: x.s.player.id, inId: x.cand.id, d: x.d }) }
  return out.map(({ outId, inId }) => ({ outId, inId }))
}
const STARTER_LIMIT: Record<Era, number> = { classic: 103, specialist: 97, analytic: 91 } // 감독 성향별 선발 기준 투구 수(평균 97). 선발이 너무 일찍 내려온다는 평가에 맞춰 옛 값(93/86/80)보다 올렸다(메이저 선발 평균 이닝 5.2→약 5.8)

const maxBy = <T>(xs: T[], f: (x: T) => number): T => xs.reduce((a, b) => (f(b) > f(a) ? b : a))
const sortBy = <T>(xs: T[], f: (x: T) => number): T[] => [...xs].sort((a, b) => f(b) - f(a))

/** 시즌 중 FA인 내 선수는 옛 구단 명단에 남아 있어도 뛰지 않는다. 비시즌(국제전)은 상관없다 */
const released = (world: World, id: string) => id === world.me.playerId && world.me.freeAgent && world.phase !== 'offseason'

/** 내 클럽 명단으로 짤 때의 내 방침. 다른 명단(대표팀·승격 비교)에는 없다 */
const myRole = (world: World, ids: string[]) => (ids === world.clubs[clubKey(world.me.teamId, world.me.level)] ? activeRole(world) : null)
const REHAB_START_BONUS = 100
/** 대체 선발을 고르는 순서(작을수록 먼저). 없는 보직은 2 */
const SPOT_RANK: Partial<Record<PenRole, number>> = { swing: 0, long: 1, setup: 3, closer: 4 }

/** 선발 5명은 체력 순이다. 마이너에서는 육성 몫만큼 젊은 투수의 성장 여지를 더해 본다 */
export function rotationOf(world: World, ids: string[], skip?: string): Player[] {
  const myId = world.me.playerId, role = myRole(world, ids)
  const able = ids.filter(id => id !== skip && !released(world, id) && world.status[id].il === null && !world.status[id].injury)
    .map(id => world.players[id]).filter(p => p.position === 'P')
  // 육성 목표: 불펜이면 빼고, 선발로 키우는 중이면 마이너에서는 선발진에 넣는다
  const goal = role ? world.me.goal : undefined
  const club = clubOf(world, ids), dev = club && world.phase === 'season' ? LEVEL_GOALS[club.split(':')[1] as Level].dev : 0
  const room = (p: Player) => (developing(p) ? Math.max(0, outlook(p) - overall(p)) : 0)
  // 빈 자리는 셋업맨·클로저가 아닌 투수로 채운다(그 밖의 투수가 모자랄 때만 올린다)
  const held = (p: Player) => { const r = world.pen?.[club as ClubKey]?.roles[p.id]; return r === 'closer' || r === 'setup' }
  const ordered = sortBy(able.filter(p => !(p.id === myId && goal === 'reliever')), p => p.pitch!.stamina + dev * room(p))
  const top = [...ordered.filter(p => !held(p)), ...ordered.filter(held)].slice(0, ROTATION_SIZE)
  const mine = goal === 'starter' && world.me.level !== 'MLB' ? able.find(p => p.id === myId) : undefined
  if (mine && !top.includes(mine)) top[top.length - 1] = mine
  return top
}

/** 막힌 자리 권유를 거절해 오늘 내 선수가 선발에서 빠지는 날인지 */
export function sitsToday(world: World, teamId: string, day: number): boolean {
  const { me } = world
  return me.bench?.year === world.year && me.bench.club === clubKey(me.teamId, me.level) && teamId === me.teamId && day % DECLINED_BENCH_EVERY === 0
}

/** 감독이 오늘 내 선수를 선발로 세워야 하는 자리: 덜 익은 주 포지션·연습 자리의 차례, 또는 선발 없이 너무 오래 지난 때. 내 클럽 경기가 아니면 null */
function repsSpot(world: World, ids: string[], teamId: string): FieldPosition | null {
  const { me } = world, p = world.players[me.playerId], key = clubKey(me.teamId, me.level)
  // 승격 판단처럼 다른 명단으로 짜 보는 라인업에는 적용하지 않는다
  if (!p.posSkill || teamId !== me.teamId || ids !== world.clubs[key] || world.phase !== 'season') return null
  const log = clubLog(world).filter(e => !e.sat), games = log.length
  const primary = FILL_ORDER.find(x => x === (me.posSwitch ?? p.position)), dev = LEVEL_GOALS[me.level].dev   // 전환을 준비하는 자리가 주 포지션이다
  // 덜 익은 주 포지션. 육성 몫을 얻은 선수만 그 레벨의 육성 비중만큼, 아니면 최소 몫
  if (primary && p.posSkill[primary] < GAME_SKILL_CAP && turnDue(world, key, primary, games, expectedShare(world).dev > 0 ? Math.max(dev, MY_TURN.learning) : MY_TURN.learning)) return primary
  // 연습 자리와 익힌 목표 자리는 다 합쳐 한 번의 차례를 나눠 쓰고(주 포지션이 밀려나지 않게), 가장 오래 안 선 곳부터
  const goals = (me.goal && activeRole(world) ? GOAL_POS[me.goal] : []).filter(x => p.posSkill![x] >= ELIGIBLE_SKILL)
  const extra = [...new Set([...world.status[p.id].practice, ...goals])].filter((x): x is FieldPosition => x !== p.position && x !== primary)
  if (extra.length && turnDue(world, key, 'extra', games, MY_TURN.practice)) {
    const last = (x: FieldPosition) => log.map(e => (e.started ? e.pos : undefined)).lastIndexOf(x)
    return extra.reduce((a, b) => (last(b) < last(a) ? b : a))
  }
  // 건강한데 벤치에만 있지 않게. 마이너의 젊은 선수는 더 자주 챙긴다
  const idle = me.level !== 'MLB' && developing(p) ? MY_TURN.youngIdleGames : MY_TURN.idleGames
  return primary && games >= idle && !log.slice(-idle).some(e => e.started) ? primary : null
}

const clubKeyOf = new WeakMap<string[], string | undefined>()
/** ids가 어느 구단의 로스터면 그 클럽 키, 임시 명단이면 undefined */
function clubOf(world: World, ids: string[]): string | undefined {
  if (!clubKeyOf.has(ids)) clubKeyOf.set(ids, Object.entries(world.clubs).find(([, v]) => v === ids)?.[0])
  return clubKeyOf.get(ids)
}
const standingOf = (world: World, ids: string[]) => world.standings[clubOf(world, ids) as ClubKey]

/** 정기 휴식일인지: 그 팀이 치른 경기 수와 선수마다 다른 주기·시작 위치로 정해 상태를 저장하지 않는다.
 *  정규시즌의 클럽 경기에서만, 대신 나갈 건강한 선수가 있을 때만 쉰다 */
function planned(world: World, ids: string[], p: Player): boolean {
  if (world.phase !== 'season') return false
  const standing = standingOf(world, ids)
  if (!standing) return false
  const isMe = p.id === world.me.playerId
  const [lo, hi] = p.position === 'C' ? REST_PLAN.catcher : REST_PLAN.period
  const u = createRng(hashSeed(world.seed, 'restcycle', p.id)).next()
  const period = Math.max(2, Math.round((lo + Math.floor(u * (hi - lo + 1))) * (p.age >= REST_PLAN.oldAge ? REST_PLAN.older : 1) * (isMe ? REST_PLAN.core : 1) * (1 - wearOf(world.status[p.id]) / 200)))   // 누적 피로가 높으면 정기 휴식이 잦다
  const offset = Math.floor(createRng(hashSeed(world.seed, 'restoffset', p.id)).next() * period)
  if ((standing.w + standing.l + offset) % period !== 0) return false
  return ids.some(id => id !== p.id && world.players[id].position !== 'P' && !world.status[id].injury && world.status[id].il === null
    && world.status[id].fatigue < REST_FATIGUE && canPlayAt(world.players[id], p.position as Exclude<Position, 'P'>))
}

/** 감독이 그날 이 야수를 쉬게 하는 이유. 지쳤으면 'tired'(90까지 확률이 오르고 같은 날에는 늘 같은 답), 정기 휴식이면 'plan' */
export function restReason(world: World, ids: string[], p: Player, day: number): 'tired' | 'plan' | null {
  const f = world.status[p.id].fatigue + wearOf(world.status[p.id]) / WEAR.managerRest   // 시즌 내내 닳은 몸이면 일찍 쉬게 한다
  const from = p.position === 'C' ? REST.catcher : REST.from
  if (f >= REST_FATIGUE || (f > from && createRng(hashSeed(world.seed, 'rest', p.id, world.year, day)).next() < (f - from) / (REST_FATIGUE - from))) return 'tired'
  return planned(world, ids, p) ? 'plan' : null
}
export const resting = (world: World, ids: string[], p: Player, day: number): boolean => restReason(world, ids, p, day) !== null

/** 이 명단이 구단 조건이 붙은 내 윈터리그 팀이면 그 조건 */
const winterMe = (world: World, ids: string[], teamId: string) =>
  world.afl?.terms && parseFallTeam(teamId) && ids.includes(world.me.playerId) ? world.afl.terms : undefined

/** 윈터리그 조건을 출전 조정으로 옮긴다: 뛰는 날은 선발 보장·불펜, 쉬는 날은 휴식 */
function winterUsage(world: World, t: WinterTerms, day: number) {
  const s = world.afl!, st = world.status[world.me.playerId]
  const ok = 'role' in t ? st.availableFromDay <= day && s.stat.pitch.outs < t.outs
    : s.day >= AFL.games || s.day % WINTER.restEvery !== WINTER.restEvery - 1 // 포스트시즌에는 쉬지 않는다
  return {
    sit: !ok, refused: false,
    start: ok && ('role' in t ? t.role === 'SP' : st.fatigue < REST_FATIGUE),
    pen: ok && 'role' in t && t.role === 'RP',
    delta: 0, to: undefined as number | undefined, penRole: undefined as PenRole | undefined, b2b: false,
  }
}

/** 내 클럽 라인업에 그날 적용되는 출전 조정. 다른 클럽이나 올스타면 모두 꺼진 값 */
export function usageOn(world: World, ids: string[], teamId: string, day: number) {
  const { me } = world
  const terms = winterMe(world, ids, teamId)
  if (terms) return winterUsage(world, terms, day)
  const u = me.usage?.club === clubKey(me.teamId, me.level) && teamId === me.teamId && ids.includes(me.playerId) ? me.usage : undefined
  const d = absDay(world, day), sit = !!u?.sit?.includes(d)
  return {
    sit, refused: sit && !!u?.benched?.includes(d), start: !sit && d <= (u?.start ?? 0), pen: d <= (u?.pen ?? 0),
    delta: u?.order && d <= u.order.until ? u.order.delta ?? 0 : 0,
    to: u?.order && d <= u.order.until ? u.order.to : undefined,
    penRole: u?.bullpen && d <= u.bullpen.until ? u.bullpen.role : undefined,
    b2b: d === u?.b2b,
  }
}

/** 내 투수가 그날 연투에 대비하고 있는가(내 클럽 경기일 때만) */
export const preparedForB2b = (world: World, day: number): boolean => {
  const u = world.me.usage
  return !!u?.b2b && u.club === clubKey(world.me.teamId, world.me.level) && absDay(world, day) === u.b2b
}

/** 오프너를 쓰는 감독 성향의 구단인가(시드로 정해진다) */
export const openerInclined = (world: World, team: string, level: Level): boolean => managerOf(world, team, level).style.pitching === 'analytic' && createRng(hashSeed(world.seed, 'opener', team)).next() < PEN.openerP * 3 // 현대 감독만 오프너를 쓴다(리그 전체 비율은 그대로)

/** 이 명단(클럽)의 주간 불펜 보직. 아직 정해지지 않았거나 다른 명단이면 undefined */
function penRolesOf(world: World, ids: string[]): Record<string, PenRole> | undefined {
  const pen = world.pen
  if (!pen) return undefined
  for (const key of Object.keys(pen) as ClubKey[]) if (world.clubs[key] === ids) return pen[key].roles
  return undefined
}

/** 주간 보직을 경기 계획에 붙인다. 클로저·셋업·롱릴리프 목록도 보직에 맞춰 다시 짠다(자리가 비면 다음 보직이 메운다) */
function withRoles(plan: GamePlan, stored: Record<string, PenRole>, rel: string[], openerId?: string): GamePlan {
  const roles: Record<string, PenRole> = {}
  for (const id of rel) roles[id] = stored[id] === 'opener' ? 'middle' : stored[id] ?? 'middle' // 불펜에 있는 오프너는 선발 자리에 쓰지 않은 날이니 중간계투
  const ids = (r: PenRole) => rel.filter(id => roles[id] === r)
  const order = plan.bullpenOrder.filter(id => rel.includes(id))
  const closerId = ids('closer')[0] ?? ids('setup')[0] ?? plan.closerId
  const setup = [...ids('setup'), ...order.filter(id => roles[id] === 'middle')].filter(id => id !== closerId).slice(0, 2)
  const long = [...ids('swing'), ...ids('long')].filter(id => id !== closerId && !setup.includes(id))
  return { ...plan, roles, closerId, setupIds: setup, longReliefIds: long, ...(openerId && { openerId }) }
}

/** LLM 감독이 고른 계획에서 보직을 거꾸로 만든다. 계획에 적힌 마무리·필승조·롱릴리프가 이긴다 */
function rolesFromPlan(plan: GamePlan, stored: Record<string, PenRole> | undefined, rel: string[]): Record<string, PenRole> {
  const roles: Record<string, PenRole> = {}
  for (const id of rel) {
    const was = stored?.[id]
    roles[id] = id === plan.closerId ? 'closer' : plan.setupIds.includes(id) ? 'setup' : plan.longReliefIds.includes(id) ? 'long'
      : was && was !== 'closer' && was !== 'setup' && was !== 'long' && was !== 'opener' ? was : 'middle'
  }
  return roles
}

/** 내 투수를 원하는 불펜 보직으로 옮긴 계획. 불펜 명단에 없으면 그대로 */
export function withPenRole(plan: GamePlan, myId: string, role: PenRole | undefined, rel: string[]): GamePlan {
  if (!role || !rel.includes(myId)) return plan
  const rest = (ids: string[]) => ids.filter(id => id !== myId)
  const others = rel.filter(id => id !== myId)
  let closerId = plan.closerId === myId ? others[0] ?? null : plan.closerId, setupIds = rest(plan.setupIds), longReliefIds = rest(plan.longReliefIds)
  const roles = plan.roles && { ...plan.roles, [myId]: role }
  if (roles && plan.closerId === myId && role !== 'closer' && closerId) roles[closerId] = 'closer' // 내가 마무리를 내놓으면 다음 투수가 맡는다
  if (role === 'closer') { if (roles && closerId && closerId !== myId) roles[closerId] = 'setup'; if (closerId) setupIds = [closerId, ...setupIds].slice(0, 2); closerId = myId }
  else if (role === 'setup') setupIds = [myId, ...setupIds].slice(0, 2)
  else if (role === 'long' || role === 'swing') longReliefIds = [myId, ...longReliefIds]
  return { ...plan, closerId, setupIds, longReliefIds, ...(roles && { roles }) }
}

/** 내 선수를 to번 자리로 옮기고 나머지 순서는 유지한다 */
function moveTo(lineup: LineupSpot[], id: string, to: number): LineupSpot[] {
  const mine = lineup.find(s => s.player.id === id)
  if (!mine) return lineup
  const rest = lineup.filter(s => s !== mine)
  rest.splice(Math.min(8, Math.max(0, to)), 0, mine)
  return rest
}

export function nextGameDay(world: World): number {
  const { me } = world
  if (world.phase === 'postseason' || inMinorPost(world)) return world.dayIndex // 시리즈는 일정표 밖이고 경기는 오늘이다
  for (let d = world.dayIndex; d < world.schedule.length; d++) {
    const games = [...world.schedule[d].games, ...(world.makeups[d] ?? [])]
    if (games.some(g => g.level === me.level && (g.home === me.teamId || g.away === me.teamId))) return d
  }
  return world.dayIndex + 1
}

export function addUsage(world: World, mod: Partial<UsageMod>): void {
  const club = clubKey(world.me.teamId, world.me.level)
  const old = world.me.usage?.club === club ? { ...world.me.usage } : undefined
  if (mod.pen !== undefined) delete old?.start // 선발 보장과 불펜은 나중 대답이 이긴다
  if (mod.start !== undefined) delete old?.pen
  const sit = [...new Set([...(old?.sit ?? []), ...(mod.sit ?? [])])]
  const benched = [...new Set([...(old?.benched ?? []), ...(mod.benched ?? [])])]
  world.me.usage = { ...old, ...mod, ...(sit.length && { sit }), ...(benched.length && { benched }), club }
}

export function buildSideFrom(world: World, ids: string[], teamId: string, day: number): TeamGameSide {
  ensurePen(world)
  const players = new Map(ids.map(id => [id, world.players[id]]))
  const st = (p: Player) => world.status[p.id]
  const injured = (p: Player) => st(p).injury !== null
  const all = ids.filter(id => world.status[id].il === null && !released(world, id)).map(id => world.players[id]) // IL 선수는 비상 배치에도 쓰지 않는다

  // ---- 야수: 쉰 선수 → 피로한 선수 → 부상자 순으로 9명 이상 후보를 모은다
  const hit = all.filter(p => p.position !== 'P')
  const healthy = hit.filter(p => !injured(p))
  const myId = world.me.playerId, use = usageOn(world, ids, teamId, day)
  const sitsMe = sitsToday(world, teamId, day) || use.sit
  const tired = new Set(healthy.filter(p => resting(world, ids, p, day)))
  let pool = healthy.filter(p => !tired.has(p) && !(sitsMe && p.id === myId))
  if (pool.length < 9) pool = [...pool, ...sortBy(healthy.filter(p => !pool.includes(p)), p => -st(p).fatigue)]
  if (pool.length < 9) pool = [...pool, ...sortBy(hit.filter(injured), p => -st(p).injury!.daysLeft)]
  if (pool.length < 9) throw new Error(`야수가 9명 미만입니다: ${teamId}`)
  // 감독은 능력치에 성적을 더해 고른다. 내 선수는 최근 타석과 감독의 신뢰를 본다
  const level = hit.length ? levelOf(world, hit[0].id) : undefined // 한 편은 같은 레벨이라 한 번만 찾는다
  const bonus = new Map(hit.map(p => [p.id, LINEUP_FORM_WEIGHT * careerValue(world, p.id, level, managerView(world, p.id))
    + (st(p).rehab ? REHAB_START_BONUS : 0) // 재활 경기는 뛰려고 내려온 것이라 먼저 세운다
    + (p.id !== myId ? 0 : teamId === world.me.teamId ? ((world.npcs[managerKey(teamId, world.me.level)]?.trust ?? 50) - 50) / 50 * TRUST_BONUS_MAX : 0)])) // npcOf는 없는 감독을 만들어 버려 읽기만 한다
  const value = (p: Player) => hitterValue(p) + bonus.get(p.id)!
  // 감독은 다 익힌 내 주 포지션을 숙련도로 깎아 보지 않는다(AI 선수는 100에서 시작한다)
  const glove = (p: Player, pos: FieldPosition) =>
    p.id === myId && p.position === pos && (p.posSkill?.[pos] ?? 0) >= GAME_SKILL_CAP ? p.bat.fielding : effectiveFielding(p, pos)
  const must = healthy.find(p => p.id === myId && use.start)
  if (must && !pool.includes(must)) pool = [...pool, must]

  const mine = pool.find(p => p.id === myId && st(p).fatigue < REST_FATIGUE && !injured(p))
  const reps = mine && !sitsMe ? repsSpot(world, ids, teamId) : null
  // 윈터리그의 타자 조건: 내 선수는 구단이 정한 자리(지명타자·부포지션·주 포지션)에만 선다
  const terms = winterMe(world, ids, teamId), held = terms && 'pos' in terms ? terms.pos : undefined
  const fixed = held ? pool.find(p => p.id === myId && !injured(p)) : undefined
  const left = pool.filter(p => p !== fixed)
  const taken = (p: Player) => left.splice(left.indexOf(p), 1)
  const placed: { player: Player; position: LineupSpot['position']; keep?: true }[] = []
  const devSpots: Player[] = [] // 육성 몫으로 선발에 선 젊은 선수
  // 정규시즌의 클럽 경기면 자리마다 오늘의 목적(팀 성적·육성·상위 준비)을 정해 그에 맞는 선수를 세운다
  const club = clubOf(world, ids), games = club ? (world.standings[club as ClubKey]?.w ?? 0) + (world.standings[club as ClubKey]?.l ?? 0) : 0
  const rehab = (p: Player) => (st(p).rehab ? REHAB_START_BONUS : 0)
  for (const pos of FILL_ORDER) {
    if (fixed && pos === held) { placed.push({ player: fixed, position: pos, keep: true }); continue }
    const practiceDay = day % 7 === 0 // 연습 포지션은 이 날만 배치 후보가 된다
    // 포지션을 바꾼 내 선수는 익히는 중인 새 주 포지션에도 선다
    const learning = (p: Player) => p.id === myId && p.position === pos && (p.posSkill?.[pos as FieldPosition] ?? 0) > 0
    // 내 주 포지션 차례가 남았으면 다른 자리에는 먼저 세우지 않는다(옮긴 자리에서 뛰게)
    const saved = (p: Player) => p.id === myId && (reps ? pos !== reps : p.position !== pos && FILL_ORDER.indexOf(p.position as FieldPosition) > FILL_ORDER.indexOf(pos))
    // 연습 포지션도 내 선수의 자리 아끼기(saved)를 따른다: 아니면 연습 날 내 선수가 다른 자리에 먼저 서고 기회의 자리에 한 번 더 서서 8명 라인업이 된다
    const able = left.filter(p => !saved(p) && ((practiceDay && st(p).practice.includes(pos)) || canPlayAt(p, pos) || learning(p)))
    const spare = left.filter(x => !(reps && x === mine && pos !== reps)) // 오늘 기회의 자리에 설 내 선수는 비상 배치에도 먼저 쓰지 않는다
    const now = (x: Player) => value(x) + 0.3 * glove(x, pos)
    const aim = club && level ? aimToday(world, club, level, pos, games) : 'team'
    const young = aim === 'dev' ? able.filter(developing) : []
    const aimed = young.length ? maxBy(young, x => outlook(x) + 0.3 * glove(x, pos) + rehab(x))
      : aim === 'prep' && able.length ? maxBy(able, x => readiness(world, teamId, x.id) + 0.3 * glove(x, pos) + rehab(x)) : undefined
    const top = able.length ? maxBy(able, now) : undefined
    const p = pos === reps && left.includes(mine!) ? mine! : aimed ?? top ?? maxBy(spare.length ? spare : left, x => x.posSkill?.[pos] ?? 0) // 비상 배치
    if (aim === 'dev' && developing(p)) devSpots.push(p)
    taken(p); placed.push({ player: p, position: pos, ...(((aimed && aimed !== top) || (pos === reps && p === mine)) && { keep: true }) })   // 내 차례로 세운 자리도 상성 조정·감독 교체에서 빼지 않는다
  }
  if (fixed && held === 'DH') placed.push({ player: fixed, position: 'DH', keep: true })
  else { const dh = maxBy(left, value); taken(dh); placed.push({ player: dh, position: 'DH' }) }
  if (must && !placed.some(s => s.player === must)) {
    const out = maxBy(placed.filter(s => canPlayAt(must, s.position)), s => -value(s.player))
    out.player = must
  }

  const stored = storedOrder(world, ids), cause: SlotCause = { code: 'other' }
  const batting = orderToday(world, teamId, placed, stored, p => LINEUP_FORM_WEIGHT * perfBonus(world, p.id, level), cause) // 감독 성향의 타순: 저장된 주간 타순에 오늘 나오는 선수를 세운다
  const from = batting.findIndex(s => s.player.id === myId)
  const moved = moveTo(batting, myId, use.to ? use.to - 1 : from + use.delta)
  const to = moved.findIndex(s => s.player.id === myId)
  if (to !== from) cause.code = 'request'
  const why = to >= 0 ? slotReason(world, teamId, heldSlot(stored, myId), to, cause) : undefined
  const lineup = why ? moved.map((s, i) => (i === to ? { ...s, why } : s)) : moved
  const used = new Set(lineup.map(s => s.player.id))
  const bench = healthy.filter(p => !used.has(p.id) && !tired.has(p) && !(terms && use.sit && p.id === myId)) // 쉬는 선수는 대타로도 내지 않는다

  // ---- 투수
  const pit = all.filter(p => p.position === 'P')
  const fit = pit.filter(p => !injured(p))
  const rotation = rotationOf(world, ids, use.pen && !use.start ? myId : undefined)
  const out = use.sit || (use.pen && !use.start) ? myId : undefined
  const forced = use.start ? fit.find(p => p.id === myId && st(p).availableFromDay <= day) : undefined
  const ready = rotation.filter(p => p.id !== out && st(p).availableFromDay <= day)
  const others = fit.filter(p => p.id !== out), spare = others.length ? others : fit
  const roles = penRolesOf(world, ids)
  // 쉰 선발이 없는 날: 쉰 투수 중 스윙맨, 롱릴리프, 나머지 순이고 셋업맨·클로저는 마지막이다
  const spot = (p: Player) => (st(p).availableFromDay <= day ? 0 : 10) + (SPOT_RANK[roles?.[p.id] ?? 'middle'] ?? 2)
  const temp = world.spot?.find(s => s.day === day && ids.includes(s.up)) // 임시로 올린 선발이 그날 던진다
  const rotStarter = temp ? world.players[temp.up] : forced ? forced
    : ready.length ? ready.reduce((a, b) => (st(b).lastStartDay < st(a).lastStartDay ? b : a))
    : spare.length ? spare.reduce((a, b) => (spot(b) - spot(a) || st(b).availableFromDay - st(a).availableFromDay || a.pitch!.stamina - b.pitch!.stamina) < 0 ? b : a)
    : pit.reduce((a, b) => (st(b).injury!.daysLeft < st(a).injury!.daysLeft ? b : a))
  // 오프너: 쉰 선발이 없거나 오프너 성향의 구단이 그렇게 정한 날은 오프너가 한 이닝을 던지고 롱릴리프·스윙맨이 이어 받는다
  const openerMan = roles && !forced && !temp && rotStarter.id !== myId
    ? fit.find(p => roles[p.id] === 'opener' && !rotation.includes(p) && p.id !== out && st(p).availableFromDay <= day && penStreak(st(p), day) < 2) : undefined
  const useOpener = openerMan && (ready.length === 0 || (openerInclined(world, teamId, level ?? 'MLB') && createRng(hashSeed(world.seed, 'openerday', teamId, day)).next() < PEN.openerDayP))
  const starter = useOpener ? openerMan : rotStarter
  const record = standingOf(world, ids), played = record ? record.w + record.l : 0
  const overworked = (p: Player) => played > 0 && (world.stats[p.id]?.g ?? 0) >= played * 0.47 + 3
  const goals = goalsFor(world, club)
  const rested = fit.filter(p => !(terms && use.sit && p.id === myId) && !rotation.includes(p) && p !== starter && st(p).availableFromDay <= day && penStreak(st(p), day) < 3 && !overworked(p)) // 4일 연속과 시즌 80경기 넘는 페이스는 안 낸다
  // 마이너의 젊은 불펜은 사흘 연속 던지지 않는다(남는 투수가 넉넉할 때)
  const spared = goals && level !== 'MLB' ? rested.filter(p => !developing(p) || penStreak(st(p), day) < DEV_OPS.penStreak) : rested
  const relief = sortBy(spared.length >= DEV_PEN_MIN ? spared : rested, pitcherValue)
  const bullpen = relief.slice(0, BULLPEN_MAX)
  // 쉰 투수가 너무 적으면 한 명이 끝까지 던지게 된다: 휴식이 덜 끝난 불펜, 그다음 선발 순으로 빨리 나을 선수부터 더한다
  if (bullpen.length < PEN_FLOOR) {
    const spare = fit.filter(p => p !== starter && p.id !== out && !bullpen.includes(p))
      .sort((a, b) => Number(a.id === myId) - Number(b.id === myId) || Number(rotation.includes(a)) - Number(rotation.includes(b)) || st(a).availableFromDay - st(b).availableFromDay || a.id.localeCompare(b.id))
    bullpen.push(...spare.slice(0, PEN_FLOOR - bullpen.length))
  }
  const myPen = relief.find(p => p.id === myId)
  if (myPen && !bullpen.includes(myPen)) bullpen[BULLPEN_MAX - 1] = myPen // 건강한 내 선수는 불펜 정원에서 밀리지 않는다

  const plan0 = defaultPlan({ lineupIds: lineup.map(s => s.player.id), benchIds: bench.map(p => p.id), availableRelieverIds: bullpen.map(p => p.id) }, players)
  const { style } = managerOf(world, teamId, level ?? 'MLB'), era = style.pitching, benchEra = style.bench
  const made: GamePlan = { ...(roles ? withRoles(plan0, roles, bullpen.map(p => p.id), useOpener ? starter.id : undefined) : plan0), starterPitchLimit: STARTER_LIMIT[era], era, benchEra }
  const plan = goals ? devPlan(world, made, { goals, key: club!, games, team: teamId, level: level!, lineup, dev: devSpots.filter(p => used.has(p.id)), starter, bullpen }) : made
  plan.pinch = { ...plan.pinch, defenseSubs: plan.pinch.defenseSubs.length ? plan.pinch.defenseSubs : defenseTable(lineup, bench, BENCH[benchEra].defGap) }
  return { teamId, lineup, bench, startingPitcher: starter, bullpen, plan: withPenRole(plan, myId, use.penRole, bullpen.map(p => p.id)) }
}

/** 그 클럽 경기에 적용하는 레벨 방침. 정규시즌의 클럽 경기가 아니면 null */
function goalsFor(world: World, club: string | undefined) {
  return club && world.phase === 'season' && !inMinorPost(world) ? LEVEL_GOALS[club.split(':')[1] as Level] : null
}

type DevContext = {
  goals: { team: number; dev: number; prep: number }; key: string; games: number; team: string; level: Level
  lineup: LineupSpot[]; dev: Player[]; starter: Player; bullpen: Player[]
}
/** 감독의 경기 계획에 레벨 방침을 섞는다. 숫자(투구 수, 도루)는 비중대로 평균을 내고, 할지 말지(번트, 교체)는 육성 몫으로 나온 선수를 지킨다 */
function devPlan(world: World, plan: GamePlan, c: DevContext): GamePlan {
  const held = c.dev.map(p => p.id)
  const out: GamePlan = { ...plan, noBunt: held, hold: held }
  const strength = c.goals.team + c.goals.prep, own = strength * plan.starterPitchLimit + (1 - strength) * DEV_OPS.neutralPitches
  if (c.level !== 'MLB') out.starterPitchLimit = Math.round(own)
  if (developing(c.starter)) {
    const upper = STARTER_LIMIT[managerOf(world, c.team, 'MLB').style.pitching]
    const pitches = Math.round(c.goals.team * plan.starterPitchLimit + c.goals.dev * DEV_OPS.pitches + c.goals.prep * upper)
    out.starterPitchLimit = pitches; out.devCap = { id: c.starter.id, pitches }
    if (c.goals.dev >= 0.5) out.starterRunLimit = plan.starterRunLimit + 1 // 맞아도 조금 더 맡긴다
  }
  const fast = c.lineup.map(s => s.player).filter(p => developing(p) && p.bat.speed >= DEV_OPS.speed)
  const steal = Math.round(plan.stealAggression + c.goals.dev * Math.max(0, DEV_OPS.steal - plan.stealAggression))
  if (fast.length) out.runnerSteal = Object.fromEntries(fast.map(p => [p.id, steal]))
  // 마이너의 마무리: 육성 날에는 키우는 투수가, 상위 준비 날에는 올라갈 투수가 맡아 본다
  if (c.level !== 'MLB') {
    const aim = aimToday(world, c.key, c.level, 'closer', c.games)
    const pool = aim === 'dev' ? c.bullpen.filter(developing) : aim === 'prep' ? c.bullpen : []
    if (pool.length) {
      const next = maxBy(pool, p => (aim === 'dev' ? outlook(p) : readiness(world, c.team, p.id))).id, was = out.closerId
      if (next !== was) {
        const without = (ids: string[]) => ids.filter(id => id !== next)
        out.closerId = next
        out.setupIds = (was ? [was, ...without(out.setupIds).filter(id => id !== was)] : without(out.setupIds)).slice(0, 2)
        out.longReliefIds = without(out.longReliefIds).filter(id => !out.setupIds.includes(id))
        if (out.roles) out.roles = { ...out.roles, [next]: 'closer', ...(was && { [was]: 'setup' }) }
      }
    }
  }
  return out
}
/** 감독(LLM)의 계획에도 그대로 지키는 육성 방침 */
function withDevRules(plan: GamePlan, from: GamePlan, starterId: string): GamePlan {
  const { noBunt, hold, runnerSteal, devCap } = from
  return { ...plan, ...(noBunt && { noBunt }), ...(hold && { hold }), ...(runnerSteal && { runnerSteal }),
    ...(devCap && { devCap }), ...(devCap?.id === starterId && { starterPitchLimit: Math.min(plan.starterPitchLimit, devCap.pitches) }) }
}

/** order가 라인업 선수 id의 순열이면 그 순서로 타순만 바꾼 새 side를, 아니면 null을 돌려준다. */
export function reorderLineup(side: TeamGameSide, order: unknown): TeamGameSide | null {
  if (!Array.isArray(order) || order.length !== side.lineup.length) return null
  const byId = new Map(side.lineup.map(s => [s.player.id, s]))
  if (new Set(order).size !== order.length || !order.every(id => typeof id === 'string' && byId.has(id))) return null
  return { ...side, lineup: order.map(id => byId.get(id as string)!) }
}

/** 아침에 발표한 라인업의 사본(JSON으로 저장할 수 있는 값만) */
export type SideSnapshot = {
  teamId: string; lineup: { id: string; position: LineupSpot['position']; why?: string; keep?: true }[]
  benchIds: string[]; starterId: string; bullpenIds: string[]; plan: GamePlan
}

export const snapshotSide = (side: TeamGameSide): SideSnapshot => ({
  teamId: side.teamId, lineup: side.lineup.map(s => ({ id: s.player.id, position: s.position, ...(s.why && { why: s.why }), ...(s.keep && { keep: s.keep }) })),
  benchIds: side.bench.map(p => p.id), starterId: side.startingPitcher.id, bullpenIds: side.bullpen.map(p => p.id), plan: structuredClone(side.plan),
})

/** 없는 id가 있거나 그 선수가 그 팀 클럽에 없으면 null */
export function restoreSide(world: World, s: SideSnapshot, ids?: string[]): TeamGameSide | null {
  const club = ids ?? LEVELS.map(l => world.clubs[clubKey(s.teamId, l)]).find(x => x?.includes(s.starterId))
  const all = [...s.lineup.map(x => x.id), ...s.benchIds, ...s.bullpenIds]
  if (!club || !all.every(id => club.includes(id))) return null
  const get = (id: string) => world.players[id]
  return {
    teamId: s.teamId, lineup: s.lineup.map(x => ({ player: get(x.id), position: x.position, ...(x.why && { why: x.why }), ...(x.keep && { keep: x.keep }) })),
    bench: s.benchIds.map(get), startingPitcher: get(s.starterId), bullpen: s.bullpenIds.map(get), plan: s.plan,
  }
}

export type ManagerCall = {
  swaps: { outId: string; inId: string }[]   // 선발 9명 중 outId 대신 벤치 inId
  order: string[] | null                     // 교체 뒤 9명의 타순
  starterId: string | null
  plan: unknown                              // validatePlan을 통과해야 쓴다
}
type ManagerOptions = { benchIds: string[]; starterIds: string[] }

/** 감독이 오늘 고를 수 있는 벤치 야수와 선발 투수 */
/** side의 선수 목록. 대표팀은 world.clubs에 없고 소속 구단과 섞이면 안 되니 ids를 꼭 넘긴다 */
const clubIds = (world: World, side: TeamGameSide, ids?: string[]): string[] =>
  ids ?? Object.values(world.clubs).find(x => x.includes(side.startingPitcher.id)) ?? [] // side에는 레벨이 없다

export function managerOptions(world: World, side: TeamGameSide, day: number, ids?: string[]): ManagerOptions {
  const club = clubIds(world, side, ids)
  const myId = world.me.playerId, use = usageOn(world, club, side.teamId, day)
  const sitsMe = sitsToday(world, side.teamId, day) || use.sit
  const benchIds = side.bench.filter(p => {
    const st = world.status[p.id]
    return !st.injury && (p.position === 'P' ? st.fatigue < REST_FATIGUE : !resting(world, club, p, day)) && !(sitsMe && p.id === myId)
  }).map(p => p.id)
  const forced = use.start && side.startingPitcher.id === myId && world.status[myId].availableFromDay <= day && !world.status[myId].injury
  const temp = world.spot?.find(s => s.day === day && club.includes(s.up))
  const starterIds = temp ? [temp.up] : forced ? [myId] : rotationOf(world, club, use.pen && !use.start ? myId : undefined) // buildSideFrom과 같아야 불펜과 겹치지 않는다
    .filter(p => !(use.sit && p.id === myId) && world.status[p.id].availableFromDay <= day).map(p => p.id)
  return { benchIds, starterIds }
}


/** LLM 계획의 id 목록을 교체 뒤 로스터에 맞게 정리한다. 모양이 깨진 값은 남겨서 validatePlan이 버리게 한다. */
function trimPlan(raw: unknown, roster: PlanRoster): unknown {
  if (!isObj(raw) || !isObj(raw.pinch)) return raw
  const { lineupIds, benchIds, availableRelieverIds: rel } = roster
  const only = (x: unknown, allowed: string[]) => Array.isArray(x) ? [...new Set(x)].filter(v => typeof v !== 'string' || allowed.includes(v)) : x
  const closerId = typeof raw.closerId === 'string' && !rel.includes(raw.closerId) ? null : raw.closerId
  const notCloser = rel.filter(id => id !== closerId)
  const used = new Set<string>()
  const subs = (x: unknown) => Array.isArray(x) ? x.filter(s => {
    if (!isObj(s) || typeof s.outId !== 'string' || typeof s.inId !== 'string') return true
    if (!lineupIds.includes(s.outId) || !benchIds.includes(s.inId) || used.has(s.inId)) return false
    used.add(s.inId)
    return true
  }) : x
  return {
    ...raw, closerId, buntBatterIds: only(raw.buntBatterIds, lineupIds),
    setupIds: only(raw.setupIds, notCloser), longReliefIds: only(raw.longReliefIds, notCloser), bullpenOrder: only(raw.bullpenOrder, rel),
    pinch: { ...raw.pinch, hitterIds: only(raw.pinch.hitterIds, benchIds), runnerIds: only(raw.pinch.runnerIds, benchIds), defenseSubs: subs(raw.pinch.defenseSubs) },
  }
}

/** 감독이 뺄 수 없는 타순의 선수: 육성·상위 준비 몫의 자리, 보장·최저 출전 차례의 내 선수(applyManagerCall이 지키는 조건) */
export function lockedIds(world: World, side: TeamGameSide, day: number, ids?: string[]): string[] {
  const club = clubIds(world, side, ids), myId = world.me.playerId
  const mine = usageOn(world, club, side.teamId, day).start || repsSpot(world, club, side.teamId) !== null
  return side.lineup.filter(s => s.keep || (mine && s.player.id === myId)).map(s => s.player.id)
}

/** 규칙으로 만든 side에 감독 결정을 얹는다. 어긋난 부분만 버리고 규칙 값을 쓴다. */
export function applyManagerCall(world: World, side: TeamGameSide, day: number, call: ManagerCall, ids?: string[]): TeamGameSide {
  const { benchIds, starterIds } = managerOptions(world, side, day, ids)
  let { lineup, bench, startingPitcher } = side
  const myId = world.me.playerId
  const use = usageOn(world, clubIds(world, side, ids), side.teamId, day)

  const spot = (id: string) => side.lineup.find(s => s.player.id === id)
  const sub = (id: string) => side.bench.find(p => p.id === id)!
  const swaps = call.swaps.filter(s => !spot(s.outId)?.keep) // 육성·상위 준비 몫의 자리는 바꾸지 않는다. 나머지는 하나라도 어긋나면 교체 전체를 버린다
  const ok = new Set(swaps.map(s => s.outId)).size === swaps.length && new Set(swaps.map(s => s.inId)).size === swaps.length
    && !((use.start || repsSpot(world, clubIds(world, side, ids), side.teamId) !== null) && swaps.some(s => s.outId === myId))
    && swaps.every(s => benchIds.includes(s.inId) && spot(s.outId) !== undefined && canPlayAt(sub(s.inId), spot(s.outId)!.position))
  if (ok) {
    lineup = lineup.map(x => { const s = swaps.find(w => w.outId === x.player.id); return s ? { player: sub(s.inId), position: x.position } : x }) // 이유는 앞 선수의 것이라 넘기지 않는다
    bench = [...bench.filter(p => !swaps.some(s => s.inId === p.id)), ...swaps.map(s => spot(s.outId)!.player)]
  }
  if (call.starterId && starterIds.includes(call.starterId)) startingPitcher = world.players[call.starterId]

  const roster = { lineupIds: lineup.map(s => s.player.id), benchIds: bench.map(p => p.id), availableRelieverIds: side.bullpen.map(p => p.id) }
  const players = new Map([...lineup.map(s => s.player), ...bench, ...side.bullpen].map(p => [p.id, p]))
  const called = validatePlan(trimPlan(call.plan, roster), roster)
  const kept = side.plan.roles // 규칙으로 짠 보직. LLM 계획에 적힌 마무리·필승조·롱릴리프가 있으면 그쪽이 이긴다
  const rule = side.plan.starterPitchLimit
  const base: GamePlan = called ? { ...called, starterPitchLimit: Math.min(rule + CALL_PITCH_SPAN, Math.max(rule - CALL_PITCH_SPAN, called.starterPitchLimit)), ...(kept && { roles: rolesFromPlan(called, kept, roster.availableRelieverIds) }), ...(side.plan.openerId && { openerId: side.plan.openerId }), ...(side.plan.era && { era: side.plan.era }), ...(side.plan.benchEra && { benchEra: side.plan.benchEra }) }
    : kept ? { ...(d => side.plan.benchEra ? { ...d, pinch: { ...d.pinch, defenseSubs: side.plan.pinch.defenseSubs.filter(x => roster.lineupIds.includes(x.outId) && roster.benchIds.includes(x.inId)) } } : d)(defaultPlan(roster, players)), roles: kept, closerId: side.plan.closerId, setupIds: side.plan.setupIds, longReliefIds: side.plan.longReliefIds, ...(side.plan.openerId && { openerId: side.plan.openerId }), ...(side.plan.era && { era: side.plan.era, starterPitchLimit: side.plan.starterPitchLimit, ...(side.plan.benchEra && { benchEra: side.plan.benchEra }) }) }
    : defaultPlan(roster, players)
  const next = { ...side, lineup, bench, startingPitcher, plan: withPenRole(withDevRules(base, side.plan, startingPitcher.id), myId, use.penRole, roster.availableRelieverIds) }
  const reordered = reorderLineup(next, call.order)
  if (!reordered) return next
  // 감독(LLM)의 타순이 타자 보직(리드오프·테이블세터·3~5번·6~9번)을 넘나들면 그 타순만 버린다. 보직 안에서 바꾸는 것은 받는다
  const at = new Map(next.lineup.map((s, i) => [s.player.id, batRole(i)]))
  if (reordered.lineup.some((s, i) => at.get(s.player.id) !== batRole(i))) return next
  const mySlot = side.lineup.findIndex(s => s.player.id === myId) // 타순 조정 중이면 감독도 내 자리는 못 바꾼다
  return (use.delta || use.to) && mySlot >= 0 ? { ...reordered, lineup: moveTo(reordered.lineup, myId, mySlot) } : reordered
}

/** 더블헤더 2차전 라인업을 아침에 미리 짠다. 1차전(first)을 치른 것으로 잠깐 셈해 두고 짠 뒤 되돌린다 */
export function secondSide(world: World, first: TeamGameSide, call: ManagerCall, day: number): TeamGameSide {
  const { me } = world, log = me.log, sp = first.startingPitcher.id
  const slot = first.lineup.findIndex(s => s.player.id === me.playerId)
  const used = [...new Set([...first.lineup.map(s => s.player.id), sp])].map(id => ({ id, st: world.status[id] }))
  const before = used.map(({ st }) => [st.fatigue, st.availableFromDay] as const)
  me.log = [...(log ?? []), { y: world.year, d: day, club: clubKey(me.teamId, me.level), played: slot >= 0 || sp === me.playerId,
    started: slot >= 0 || sp === me.playerId, slot: slot < 0 ? null : slot + 1, role: sp === me.playerId ? 'SP' : null,
    ...(slot >= 0 && { pos: first.lineup[slot].position }), bat: null, pitch: null }]
  for (const { id, st } of used) {
    st.fatigue = Math.min(100, st.fatigue + (id === sp ? 6 : 4))
    if (id === sp) st.availableFromDay = day + 1
  }
  try {
    return applyManagerCall(world, buildSide(world, me.teamId, me.level, day), day, call)
  } finally {
    used.forEach(({ st }, i) => { [st.fatigue, st.availableFromDay] = before[i] })
    if (log) me.log = log; else delete me.log
  }
}

/** 아침에 정한 선발 라인업대로 세운다. 그사이 다치거나 빠진 자리만 지금 선수로 채우고, 벤치·불펜은 지금 것을 쓴다 */
export function keepLineup(world: World, now: TeamGameSide, s: SideSnapshot): TeamGameSide {
  const ids = clubIds(world, now)
  const ok = (id: string) => ids.includes(id) && !world.status[id].injury && world.status[id].il === null
  const pool = [...now.lineup.map(x => x.player), ...now.bench]
  const taken = new Set(s.lineup.map(x => x.id).filter(ok))
  const lineup: LineupSpot[] = []
  for (const { id, position, why, keep } of s.lineup) {
    const free = pool.filter(p => !taken.has(p.id) && ok(p.id))
    const player = ok(id) ? world.players[id] : free.find(p => canPlayAt(p, position)) ?? free[0]
    if (!player) return now
    taken.add(player.id); lineup.push({ player, position, ...(why && player.id === id && { why }), ...(keep && player.id === id && { keep }) })
  }
  const startingPitcher = ok(s.starterId) ? world.players[s.starterId] : now.startingPitcher
  const bench = pool.filter(p => !taken.has(p.id)), bullpen = now.bullpen.filter(p => p.id !== startingPitcher.id)
  const roster = { lineupIds: lineup.map(x => x.player.id), benchIds: bench.map(p => p.id), availableRelieverIds: bullpen.map(p => p.id) }
  const players = new Map([...lineup.map(x => x.player), ...bench, ...bullpen].map(p => [p.id, p]))
  return { ...now, lineup, bench, startingPitcher, bullpen, plan: validatePlan(trimPlan(s.plan, roster), roster) ?? withDevRules(defaultPlan(roster, players), s.plan, startingPitcher.id) }
}

export function buildSide(world: World, teamId: string, level: Level, day: number): TeamGameSide {
  return buildSideFrom(world, world.clubs[clubKey(teamId, level)], teamId, day)
}
