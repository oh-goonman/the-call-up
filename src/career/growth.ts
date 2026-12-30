import { ageLeagues } from './intl/leagues'
import { preserve } from './archive'
import { createRng, hashSeed, normal, type Rng } from '../sim/rng'
import type { Player, Position } from '../sim/types'
import { clampRating, generatePlayer, RATING_MAX, RATING_MIN } from './generate'
import { overall } from './overall'
import { minorContractOf } from './minor-contract'
import { removeFromForty } from './roster'
import { AGING, aiDev, DEV_PLAY, GROWTH_WEEKS, MINOR_AGE_CAP } from './rules'
import { clubKey, freshStatus, worldRng, type ClubKey, type Rating, type World } from './world'
import { clamp } from '../util'
import { farewellPlayer } from './club-news'

export const TRAIN_EXP_PER_POINT = 200
/** 훈련으로 느는 폭은 나이가 들수록 준다. 실제 MLB는 20대 후반이 정점이고 30대에 내려온다. */
const trainScale = (age: number): number => (age <= 24 ? 1 : age <= 27 ? 0.8 : age <= 30 ? 0.55 : 0.3)

/** 한 해의 나이 효과(능력치 점수). 30세 이상은 주력·체력·구속이 1.5배 빨리 줄어든다.
 *  30대 하락은 나이 든 선수가 메이저 자리를 너무 오래 지키지 않게(해마다 데뷔·서비스 연차 분포가 실제와 같게) 맞췄다 */
export function ageDrift(age: number, r: Rating): number {
  const base = age <= 21 ? 2.0 : age <= 24 ? 1.2 : age <= 27 ? 0.4 : age <= 30 ? AGING.late20s : age <= 33 ? AGING.early30s : AGING.mid30s
  return age >= 30 && (r === 'speed' || r === 'stamina' || r === 'velocity') ? base * 1.5 : base
}

/** AI 선수의 한 해 성장분: 나이 효과 가운데 오르는 몫과 경기 경험. 출전량 배율이 여기에 걸린다 */
export const aiGrowth = (age: number): number => Math.max(0, ageDrift(age, 'contact')) + aiDev(age)

/** 훈련 경험치와 나이 효과, 무작위를 쌓고 1점이 찰 때마다 능력치를 바꾼다. share는 이번에 지나간 한 해의 몫. 내 선수도 같은 규칙. */
export function growPlayer(rng: Rng, world: World, id: string, share = 1, play = 1): void {
  const p = world.players[id], st = world.status[id], prog = st.prog ??= {}
  const dev = id === world.me.playerId ? 0 : (aiDev(p.age) + aiGrowth(p.age) * (play - 1)) * share   // AI 선수는 경기 경험으로 크고 많이 뛸수록 성장분이 더 크다(내 선수는 훈련 경험치)
  const apply = <K extends string>(r: Record<K, number>): Record<K, number> =>
    Object.fromEntries((Object.keys(r) as K[]).map(k => {
      const key = k as Rating
      const total = (prog[key] ?? 0) + (st.exp[key] ?? 0) / TRAIN_EXP_PER_POINT * trainScale(p.age) + ageDrift(p.age, key) * share + dev + normal(rng, 0, Math.sqrt(share))
      const step = Math.trunc(total), next = clampRating(r[k] + step)
      // 상·하한에 닿은 방향으로는 더 쌓지 않는다. 세 자리로 줄이는 것은 저장 크기 때문
      const rest = (next >= RATING_MAX && total > step) || (next <= RATING_MIN && total < step) ? 0 : Math.round((total - step) * 1000) / 1000
      if (rest) prog[key] = rest; else delete prog[key]
      return [k, next]
    })) as Record<K, number>
  p.bat = apply(p.bat)
  if (p.pitch) p.pitch = apply(p.pitch)
  st.exp = {}
}

/**
 * AI 유망주의 출전량 배율. 레벨·보직(야수·선발·불펜)·나이대가 같은 선수끼리 견줘 평균이 1이라 리그 전체의 성장량은 그대로다.
 * 야수는 팀 경기 대비 선발, 투수는 팀 경기 대비 던진 아웃. 다친 선수와 정규시즌 밖은 1
 */
export function playFactors(world: World): Map<string, number> {
  const out = new Map<string, number>()
  if (world.phase !== 'season') return out
  const groups = new Map<string, [string, number][]>()
  for (const [key, ids] of Object.entries(world.clubs)) {
    const s = world.standings[key as ClubKey], games = s ? s.w + s.l : 0
    if (games < DEV_PLAY.games) continue
    for (const id of ids) {
      const p = world.players[id], st = world.status[id], dev = aiGrowth(p.age)
      if (id === world.me.playerId || !dev || st.injury || st.il !== null) continue
      const line = world.stats[id], pitcher = p.position === 'P'
      const kind = !pitcher ? 'H' : line && line.gs * 2 > line.g ? 'SP' : 'RP'
      const group = `${key.split(':')[1]}|${kind}|${dev}`
      let list = groups.get(group)
      if (!list) groups.set(group, list = [])
      list.push([id, line ? (pitcher ? line.pitch.outs : line.gs) / games : 0])
    }
  }
  for (const list of groups.values()) {
    const mean = list.reduce((a, [, r]) => a + r, 0) / list.length
    if (!mean) continue
    const raw = list.map(([id, r]) => [id, DEV_PLAY.base + DEV_PLAY.per * Math.min(DEV_PLAY.cap, r / mean)] as const)
    const scale = raw.reduce((a, [, f]) => a + f, 0) / raw.length
    for (const [id, f] of raw) out.set(id, f / scale)
  }
  return out
}

/** 한 주치 성장. 월드 RNG를 쓰지 않아 다른 결과의 순서를 흔들지 않는다. */
export function growWeek(world: World): void {
  const rng = createRng(hashSeed(world.seed, 'growth', world.year, world.phase, world.dayIndex, world.offseasonWeek))
  const play = playFactors(world)
  for (const id of Object.keys(world.players)) growPlayer(rng, world, id, 1 / GROWTH_WEEKS, play.get(id))
}

export const forceRetire = (p: Player): boolean => p.age >= 42 || (p.age >= 34 && overall(p) < 28)

export function aiRetires(rng: Rng, p: Player): boolean {
  if (p.age >= 42) return true
  if (p.age < 35) return false
  return rng.next() < clamp((p.age - 34) * 0.1 + Math.max(0, 40 - overall(p)) * 0.01, 0, 0.95)
}

/** 같은 포지션의 ROK 신인을 만들어 구단 ROK 클럽에 넣고 id를 돌려준다. */
export function addRookie(world: World, rng: Rng, teamId: string, position: Position): string {
  const rookie = generatePlayer(rng, { level: 'ROK', position, usedNames: new Set(Object.values(world.players).map(p => p.name)) })
  let rid = rookie.id, n = 1
  while (world.players[rid]) rid = `${rookie.id}-${n++}`
  world.players[rid] = { ...rookie, id: rid }; world.status[rid] = freshStatus()
  minorContractOf(world, rid)
  world.clubs[clubKey(teamId, 'ROK')].push(rid)
  return rid
}

/** 레벨별 나이 상한을 넘긴 마이너 선수를 방출하고 같은 포지션의 ROK 신인으로 채운다. 월드 RNG를 쓰지 않는다. */
export function releaseAged(world: World): void {
  const rng = createRng(hashSeed(world.seed, 'aged', world.year))
  const keep = new Set([world.me.playerId, world.me.pendingTrade?.swapped, ...world.waivers.map(w => w.id), ...Object.values(world.forty).flat()])
  for (const [key, ids] of Object.entries(world.clubs)) {
    const [teamId, level] = key.split(':')
    if (level === 'MLB') continue
    for (const id of [...ids]) {
      const p = world.players[id]
      if (keep.has(id) || p.age <= MINOR_AGE_CAP[level as keyof typeof MINOR_AGE_CAP]) continue
      ids.splice(ids.indexOf(id), 1)
      preserve(world, id); delete world.players[id]; delete world.status[id]
      addRookie(world, rng, teamId, p.position)
    }
  }
}

/** 해가 바뀔 때: 모든 선수 나이 +1, AI 은퇴, 은퇴자 수만큼 같은 종류의 ROK 신인을 구단 풀에 넣는다. */
export function growWorld(world: World): { retired: string[] } {
  const rng = worldRng(world)
  const myId = world.me.playerId
  world.aged = true
  for (const p of Object.values(world.players)) p.age++

  const retired: string[] = []
  for (const [key, ids] of Object.entries(world.clubs)) {
    const [teamId] = key.split(':')
    for (const id of [...ids]) {
      const p = world.players[id]
      if (id === myId || !aiRetires(rng, p)) continue
      retired.push(id)
      if (teamId === world.me.teamId && world.forty[teamId].includes(id)) farewellPlayer(world, id)   // 내 구단 40인의 은퇴
      ids.splice(ids.indexOf(id), 1)
      removeFromForty(world, teamId, id)
      preserve(world, id); delete world.players[id]; delete world.status[id]
      addRookie(world, rng, teamId, p.position)
    }
  }
  // 자유계약 풀도 같은 은퇴 규칙(풀 배열 순서대로 rng 소비). 클럽 은퇴 뒤에 처리해 기존 rng 순서를 바꾸지 않는다.
  for (const id of [...world.freeAgents]) {
    if (!aiRetires(rng, world.players[id])) continue
    if (world.status[id]?.faExit && world.status[id].faFrom === world.me.teamId) farewellPlayer(world, id)   // 내 구단에서 FA로 나간 선수의 은퇴
    world.freeAgents.splice(world.freeAgents.indexOf(id), 1)
    preserve(world, id); delete world.players[id]; delete world.status[id]
  }
  ageLeagues(world)   // 국가대표 후보 리그 선수도 나이를 먹는다
  return { retired }
}
