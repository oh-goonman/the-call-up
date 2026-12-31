import { gradeName } from '../sim/grade'
import { posGroup } from './allocation'
import { check, withChecks } from './checks'
import { fromRole } from './news'
import { remember } from '../npc/state'
import type { Decisions } from './decisions'
import { ELIGIBLE_SKILL, type FieldPosition, type Player } from '../sim/types'
import { ADJACENT_SKILL, LEVEL_MEAN } from './generate'
import { GOAL_NAME, GOAL_POS, specialty, widenGoal, type Goal } from './goal'
import { hitterValue } from './overall'
import { ABANDONED_SKILL, CONVERT_SKILL, EXPAND_START_CAP, POSITION_KO } from './rules'
import { addNews, clubKey, clubOf, type World } from './world'
import { FIELD_POSITIONS as FIELD } from './generate'

export type PositionCandidate = { kind: 'change' | 'expand'; position: FieldPosition; reason: 'blocked' | 'misfit' | 'opportunity' }

const GAP = 8          // 이만큼 더 나은 선수가 있으면 주전 경쟁에서 막힌 것
const MIN_SKILL = 50   // 후보 포지션으로 고려하는 최소 숙련도
const MIN_REQUEST = 40 // 비시즌 요청이 받아들여지는 최소 숙련도(계획 작성 결정)

/** 설계 8절: 막힘(blocked) → 맞지 않음(misfit) → 기회(opportunity) 순으로 최대 3개. */
export function positionCandidates(world: World, playerId: string): PositionCandidate[] {
  const p = world.players[playerId]
  if (p.position === 'P' || p.position === 'DH' || !p.posSkill || world.status[playerId].il) return []
  const primary = p.position
  const mates = world.clubs[clubOf(world, playerId)].map(id => world.players[id]).filter(q => q.id !== p.id && q.position !== 'P')
  const mine = hitterValue(p)
  const better = (q: Player) => hitterValue(q) >= mine + GAP
  const skill = p.posSkill
  // 익혀 둔 곳이거나, 지금 포지션에서 옮겨 가기 쉬운 곳(가까운 순)
  const near = Object.entries(ADJACENT_SKILL[primary]).sort((a, b) => b[1] - a[1]).map(([x]) => x as FieldPosition)
  const plausible = (x: FieldPosition) => near.includes(x) || skill[x] >= MIN_SKILL
  const out: PositionCandidate[] = []

  if (mates.some(q => q.position === primary && better(q)))
    for (const x of FIELD) if (x !== primary && plausible(x) && !mates.some(q => q.position === x && better(q))) out.push({ kind: 'change', position: x, reason: 'blocked' })

  const misfit: Partial<Record<FieldPosition, { weak: boolean; to: FieldPosition[] }>> = {
    SS: { weak: p.bat.arm < 40, to: ['2B'] },
    C: { weak: p.bat.fielding < 40, to: ['1B'] },
    CF: { weak: p.bat.speed < 40, to: ['LF', 'RF'] },
  }
  const m = misfit[primary]
  if (m?.weak) for (const x of m.to) if (plausible(x)) out.push({ kind: 'change', position: x, reason: 'misfit' })

  const starter = !mates.some(q => q.position === primary && hitterValue(q) > mine)
  if (!starter) for (const x of FIELD) {
    const able = mates.filter(q => (q.posSkill?.[x] ?? 0) >= ELIGIBLE_SKILL).length
    if (x !== primary && able < 2 && plausible(x) && skill[x] < ELIGIBLE_SKILL && !world.status[playerId].practice.includes(x))
      out.push({ kind: 'expand', position: x, reason: 'opportunity' })
  }

  // 그래도 권할 것이 없으면 가장 가까운 새 포지션을 익혀 보자고 한다(연습 중일 때는 빼고)
  const fresh = near.find(x => skill[x] < ELIGIBLE_SKILL)
  if (!out.length && fresh && !world.status[playerId].practice.length) out.push({ kind: 'expand', position: fresh, reason: 'opportunity' })

  if (playerId === world.me.playerId && world.me.posSwitch) return [] // 포지션 전환을 준비하는 중에는 새로 권하지 않는다
  // 육성 목표가 있으면 그 자리만 권한다. 주전 경쟁에 막혔거나 지금 자리가 맞지 않을 때는 밖의 자리도 권한다
  const goal = playerId === world.me.playerId ? world.me.goal : undefined
  const seen = new Set<string>()
  return out.filter(c => !goal || c.reason !== 'opportunity' || GOAL_POS[goal].includes(c.position)).filter(c => { const k = `${c.kind}:${c.position}`; if (seen.has(k)) return false; seen.add(k); return true }).slice(0, 3)
}

/** 새 자리의 시작 숙련도: 해 본 자리는 남은 값, 처음이면 지금 주 포지션에서 가까운 만큼 */
function startSkill(p: Player, to: FieldPosition): number {
  const cur = p.posSkill![to]
  if (cur >= CONVERT_SKILL) return cur
  const near = p.position === 'DH' || p.position === 'P' ? undefined : ADJACENT_SKILL[p.position][to]
  return Math.max(cur, near ?? CONVERT_SKILL)
}

export function acceptCandidate(world: World, playerId: string, c: PositionCandidate): void {
  const p = world.players[playerId], st = world.status[playerId]
  // 다른 자리로 옮기기로 하면 준비하던 전환은 그만둔다
  const pending = playerId === world.me.playerId ? world.me.posSwitch : undefined
  if (c.kind === 'change' && pending && pending !== c.position) {
    delete world.me.posSwitch
    st.practice = st.practice.filter(x => x !== pending)
  }
  if (c.kind === 'change' && startSkill(p, c.position) < ELIGIBLE_SKILL) {
    // 아직 경기에서 맡을 수준이 아니면 주 포지션은 그대로 두고 새 자리를 연습한다. 출전 수준이 되면 옮긴다(switchPosition)
    p.posSkill![c.position] = startSkill(p, c.position)
    if (!st.practice.includes(c.position)) st.practice.push(c.position)
    world.me.posSwitch = c.position
    world.me.pendingOffer = null
    addNews(world, `${POSITION_KO[c.position]} 전환을 준비합니다. 숙련도가 숙련 등급이 되면 옮깁니다`, 'mine', true, { ...fromRole(world, 'manager'), bio: '' })
    return
  }
  if (c.kind === 'change') {
    const old = p.position
    p.posSkill![c.position] = startSkill(p, c.position)
    p.position = c.position
    // 버린 자리는 잊어 간다
    if (old !== 'DH' && old !== 'P') p.posSkill![old] = Math.min(p.posSkill![old], ABANDONED_SKILL)
    st.practice = st.practice.filter(x => x !== c.position && x !== old)
    if (p.posSkill![c.position] < ELIGIBLE_SKILL) st.practice.push(c.position)
    // 목표 밖으로 옮겼으면 새 자리에 맞춰 목표를 다시 정한다
    const goal = playerId === world.me.playerId ? world.me.goal : undefined
    if (goal && !GOAL_POS[goal].includes(c.position)) setGoal(world, specialty(world))
  } else {
    expand(p, st.practice, c.position)
    if (playerId === world.me.playerId && world.me.goal) setGoal(world, world.me.goal)
  }
  if (playerId === world.me.playerId) {
    world.me.pendingOffer = null
    addNews(world, c.kind === 'change' ? `${POSITION_KO[c.position]}로 포지션을 바꿨습니다` : `${POSITION_KO[c.position]} 연습을 시작합니다`, 'mine', c.kind === 'change', { ...fromRole(world, 'manager'), bio: '' })
  }
}

/** 준비하던 새 주 포지션이 출전 수준이 됐을 때: 주 포지션을 옮기고 버린 자리는 잊어 간다 */
export function switchPosition(world: World): void {
  const to = world.me.posSwitch, p = world.players[world.me.playerId], st = world.status[p.id]
  if (!to || !p.posSkill) return
  delete world.me.posSwitch
  const old = p.position
  p.position = to
  if (old !== 'DH' && old !== 'P') p.posSkill[old] = Math.min(p.posSkill[old], ABANDONED_SKILL)
  st.practice = st.practice.filter(x => x !== to && x !== old)
  if (world.me.goal && !GOAL_POS[world.me.goal].includes(to)) setGoal(world, specialty(world))
  addNews(world, `${POSITION_KO[to]}로 포지션을 바꿨습니다`, 'mine', true, { ...fromRole(world, 'manager'), bio: '' })
}

function expand(p: Player, practice: FieldPosition[], to: FieldPosition): void {
  p.posSkill![to] = Math.max(p.posSkill![to], Math.min(startSkill(p, to), EXPAND_START_CAP))
  if (!practice.includes(to)) practice.push(to)
}

const GOAL_PRACTICE = 2 // 한꺼번에 익히는 새 자리 수
/** 익힌 정도·빠진 묶음·거리가 모두 같을 때의 순서: 센터라인부터 */
const SPINE: FieldPosition[] = ['SS', '2B', 'CF', '3B', 'LF', 'RF', '1B', 'C']
/**
 * 목표 자리 중 아직 못 뛰는 곳을 연습에 올린다. 익힌 정도가 높은 곳이 먼저고, 새 자리는 아직 한 곳도 없는 묶음(포수·내야·외야),
 * 그다음 주 포지션에서 가까운 순이다. knownOnly면 이미 해 본 자리만 올린다
 */
export function fillPractice(world: World, knownOnly = false): void {
  const goal = world.me.goal, p = world.players[world.me.playerId], st = world.status[p.id]
  if (!goal || !p.posSkill) return
  const skill = p.posSkill, near: Partial<Record<FieldPosition, number>> = p.position === 'DH' || p.position === 'P' ? {} : ADJACENT_SKILL[p.position]
  const want = GOAL_POS[goal].filter(x => x !== p.position && skill[x] < ELIGIBLE_SKILL && !st.practice.includes(x) && (!knownOnly || skill[x] > 0))
  const held = new Set(FIELD.filter(x => x === p.position || st.practice.includes(x) || skill[x] > 0).map(posGroup))
  const lacks = (x: FieldPosition) => Number(!held.has(posGroup(x)))
  let left = GOAL_PRACTICE - st.practice.filter(x => GOAL_POS[goal].includes(x)).length
  for (; left > 0 && want.length; left--) {
    want.sort((a, b) => skill[b] - skill[a] || lacks(b) - lacks(a) || (near[b] ?? 0) - (near[a] ?? 0) || SPINE.indexOf(a) - SPINE.indexOf(b))
    const x = want.shift()!
    held.add(posGroup(x))
    expand(p, st.practice, x)
  }
}

/** 목표를 정하거나 바꾼다. 이미 연습하는 자리가 있으면 그 자리까지 담아 넓힌다 */
export function setGoal(world: World, goal: Goal, knownOnly = false): void {
  world.me.goal = widenGoal(goal, world.status[world.me.playerId].practice)
  fillPractice(world, knownOnly)
}

/** 비시즌에 내가 직접 요청한다. 감독 권유와 달리 후보 목록과 무관하다. */
export function requestPosition(world: World, playerId: string, kind: 'change' | 'expand', position: FieldPosition): { ok: boolean; reason?: string } {
  const p = world.players[playerId]
  if (world.phase !== 'offseason') return { ok: false, reason: '포지션 요청은 비시즌에만 할 수 있습니다' }
  if (p.position === 'P' || !p.posSkill) return { ok: false, reason: '투수는 포지션을 바꿀 수 없습니다' }
  if (world.me.posAsked) return { ok: false, reason: '이번 비시즌에 이미 포지션을 요청했습니다' }
  if (p.position === position) return { ok: false, reason: '이미 그 포지션입니다' }
  if (kind === 'expand' && p.posSkill[position] >= ELIGIBLE_SKILL) return { ok: false, reason: '이미 소화할 수 있는 포지션입니다' }
  if (p.posSkill[position] < MIN_REQUEST && !(p.position !== 'DH' && position in ADJACENT_SKILL[p.position])) return { ok: false, reason: '그 포지션에는 아직 기본기가 부족합니다' }
  if (kind === 'change') { // 팀 사정: 그 자리에 나보다 나은 선수가 있으면 옮기지 않는다
    const better = world.clubs[clubOf(world, playerId)].map(id => world.players[id])
      .filter(q => q.id !== playerId && q.position === position && hitterValue(q) > hitterValue(p))
      .sort((a, b) => hitterValue(b) - hitterValue(a))[0]
    if (better) return { ok: false, reason: `그 자리에는 ${better.name} 선수가 있습니다` }
  } else {
    const { practice } = world.status[playerId]
    if (practice.length >= GOAL_PRACTICE && !practice.includes(position)) return { ok: false, reason: `이미 새 자리 ${GOAL_PRACTICE}곳을 익히는 중입니다` }
  }
  acceptCandidate(world, playerId, { kind, position, reason: 'opportunity' })
  world.me.posAsked = true
  return { ok: true }
}

/** 비시즌의 선발/불펜 요청. 불펜은 늘 받고, 선발은 체력이 레벨 평균은 돼야 한다. 비시즌에 한 번 */
export function requestRole(world: World, want: 'starter' | 'reliever'): { ok: boolean; reason?: string } {
  const p = world.players[world.me.playerId]
  if (p.position !== 'P') return { ok: false, reason: '보직 요청은 투수만 할 수 있습니다' }
  if (world.phase !== 'offseason') return { ok: false, reason: '보직 요청은 비시즌에만 할 수 있습니다' }
  if (world.me.roleAsked) return { ok: false, reason: '이번 비시즌에 이미 보직을 바꿨습니다' }
  if (world.me.goal === want) return { ok: false, reason: '이미 그 보직입니다' }
  if (want === 'starter' && p.pitch!.stamina < LEVEL_MEAN[world.me.level]) return { ok: false, reason: '체력이 선발로 던지기에 부족합니다' }
  setGoal(world, want)
  world.me.roleAsked = true
  addNews(world, `${GOAL_NAME[want]} 보직 요청이 받아들여졌습니다`, 'mine', false, { ...fromRole(world, 'manager'), bio: '' })
  return { ok: true }
}

export function declineCandidate(world: World): void {
  const me = world.me
  const blocked = me.pendingOffer?.reason === 'blocked'
  me.pendingOffer = null
  addNews(world, '포지션 제안을 거절했습니다', 'mine', false, { ...fromRole(world, 'manager'), bio: '' })
  if (blocked) {
    me.bench = { year: world.phase === 'offseason' ? world.year + 1 : world.year, club: clubKey(me.teamId, me.level) }
    addNews(world, withChecks('감독이 당분간 선발에서 자주 빼겠다고 합니다', check('✕', '포지션 제안 거절')), 'mine', false, { ...fromRole(world, 'manager'), bio: '' })
  }
}

/** 후보가 있으면 감독에게 묻고, 권하면 대기 제안으로 남긴다. 통보할 문장을 돌려준다(권하지 않으면 null) */
export async function askPositionOffer(world: World, decisions: Decisions, candidates: PositionCandidate[]): Promise<string | null> {
  if (!candidates.length) return null
  const { pick, line } = await decisions.positionAdvice({ player: world.players[world.me.playerId], candidates })
  if (!pick) return null
  world.me.pendingOffer = pick
  remember(world, 'manager', '포지션 변경·확대를 권함')
  return withChecks(line || '감독이 포지션 변경을 권합니다', positionReason(world, pick))
}

/** 포지션 권유의 근거 목록: 권하게 된 사정, 그 자리의 숙련도, 받아들인 뒤의 절차 */
export function positionReason(world: World, c: PositionCandidate): string {
  const p = world.players[world.me.playerId], to = POSITION_KO[c.position], skill = p.posSkill?.[c.position] ?? 0
  const mates = world.clubs[clubOf(world, p.id)].map(id => world.players[id]).filter(q => q.id !== p.id && q.position !== 'P')
  const why = c.reason === 'blocked' ? check('✕', `${POSITION_KO[p.position as FieldPosition]}에는 평가가 더 높은 선수가 있음`)
    : c.reason === 'misfit' ? check('✕', p.position === 'SS' ? `송구 능력치 ${p.bat.arm}` : p.position === 'C' ? `수비 능력치 ${p.bat.fielding}` : `주력 능력치 ${p.bat.speed}`)
    : check('✓', `이 팀에 ${to}를 맡을 수 있는 선수가 ${mates.filter(q => (q.posSkill?.[c.position] ?? 0) >= ELIGIBLE_SKILL).length}명뿐`)
  const able = skill >= ELIGIBLE_SKILL
  const prep = c.kind === 'change' && !able ? check('·', `받아들이면 숙련 등급까지 지금 자리에서 뛰며 연습한 뒤 옮김`) : ''
  return withChecks(why, check(able ? '✓' : '✕', `${to} 숙련도 ${gradeName(skill)}${able ? '' : ', 아직 경기에서 맡을 수준은 아님'}`), prep)
}
