import { ELIGIBLE_SKILL, type FieldPosition, type Player } from '../sim/types'
import { ADJACENT_SKILL } from './generate'
import { hitterValue } from './overall'
import { ABANDONED_SKILL, CONVERT_SKILL, EXPAND_START_CAP, POSITION_KO } from './rules'
import { addNews, clubKey, clubOf, type World } from './world'

export type PositionCandidate = { kind: 'change' | 'expand'; position: FieldPosition; reason: 'blocked' | 'misfit' | 'opportunity' }

const FIELD: FieldPosition[] = ['C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF']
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

  const seen = new Set<string>()
  return out.filter(c => { const k = `${c.kind}:${c.position}`; if (seen.has(k)) return false; seen.add(k); return true }).slice(0, 3)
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
  if (c.kind === 'change') {
    const old = p.position
    p.posSkill![c.position] = startSkill(p, c.position)
    p.position = c.position
    // 버린 자리는 잊어 간다
    if (old !== 'DH' && old !== 'P') p.posSkill![old] = Math.min(p.posSkill![old], ABANDONED_SKILL)
    st.practice = st.practice.filter(x => x !== c.position && x !== old)
    if (p.posSkill![c.position] < ELIGIBLE_SKILL) st.practice.push(c.position)
  } else {
    p.posSkill![c.position] = Math.max(p.posSkill![c.position], Math.min(startSkill(p, c.position), EXPAND_START_CAP))
    if (!st.practice.includes(c.position)) st.practice.push(c.position)
  }
  if (playerId === world.me.playerId) {
    world.me.pendingOffer = null
    addNews(world, c.kind === 'change' ? `${POSITION_KO[c.position]}로 포지션을 바꿨습니다` : `${POSITION_KO[c.position]} 연습을 시작합니다`, undefined, c.kind === 'change')
  }
}

/** 비시즌에 내가 직접 요청한다. 감독 권유와 달리 후보 목록과 무관하다. */
export function requestPosition(world: World, playerId: string, kind: 'change' | 'expand', position: FieldPosition): { ok: boolean; reason?: string } {
  const p = world.players[playerId]
  if (world.phase !== 'offseason') return { ok: false, reason: '포지션 요청은 비시즌에만 할 수 있습니다' }
  if (p.position === 'P' || !p.posSkill) return { ok: false, reason: '투수는 포지션을 바꿀 수 없습니다' }
  if (p.position === position) return { ok: false, reason: '이미 그 포지션입니다' }
  if (kind === 'expand' && p.posSkill[position] >= ELIGIBLE_SKILL) return { ok: false, reason: '이미 소화할 수 있는 포지션입니다' }
  if (p.posSkill[position] < MIN_REQUEST && !(p.position !== 'DH' && position in ADJACENT_SKILL[p.position])) return { ok: false, reason: '그 포지션에는 아직 기본기가 부족합니다' }
  acceptCandidate(world, playerId, { kind, position, reason: 'opportunity' })
  return { ok: true }
}

export function declineCandidate(world: World): void {
  const me = world.me
  const blocked = me.pendingOffer?.reason === 'blocked'
  me.declined++
  me.pendingOffer = null
  addNews(world, '포지션 제안을 거절했습니다')
  if (blocked) {
    me.bench = { year: world.phase === 'offseason' ? world.year + 1 : world.year, club: clubKey(me.teamId, me.level) }
    addNews(world, '감독이 당분간 선발에서 자주 빼겠다고 합니다')
  }
}
