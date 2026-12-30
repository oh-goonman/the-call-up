import type { Level } from '../data/teams'
import { createRng, hashSeed } from '../sim/rng'
import type { Player } from '../sim/types'
import { ageDrift } from './growth'
import { inMinorPost } from './minor-post'
import { stintLog } from './form'
import { rotationOf } from './lineup'
import { hitterValue, overall } from './overall'
import { mgrMerit } from './perf'
import { aiDev, DEV_AGE, FORTY_PREP_BONUS, GAME_SKILL_CAP, LEVEL_GOALS, MY_TURN, ROTATION_SIZE } from './rules'
import type { Role } from './role'
import { clubKey, type World } from './world'

/** 선발 한 자리를 오늘 무엇에 쓰는가: 팀 성적 / 선수 육성 / 상위 레벨 준비 */
export type Aim = 'team' | 'dev' | 'prep'
const AIMS: Aim[] = ['team', 'dev', 'prep']

/** 레벨 운영 방침을 쓰는 때인가. 포스트시즌과 정규시즌 밖은 팀 성적만 본다 */
const goalsOn = (world: World): boolean => world.phase === 'season' && !inMinorPost(world)

/** 감독 성향이 드러나는 세기(0~1): 팀 성적 + 상위 준비 몫. 낮은 레벨일수록 구단 공통 운영에 가깝다 */
export function styleStrength(world: World, level: Level): number {
  if (!goalsOn(world)) return 1
  const g = LEVEL_GOALS[level]
  return g.team + g.prep
}

/** 0~1에 고르게 퍼지는 수열(황금비). 저장하는 상태 없이 n번째 경기의 값을 정한다 */
const spread = (seed: number, n: number, ...key: string[]): number => (createRng(hashSeed(seed, ...key)).next() + n * 0.6180339887498949) % 1

/** 그 클럽의 n번째 경기에서 그 자리의 목적. 시즌 전체로 보면 레벨의 비중대로 나뉜다 */
export function aimToday(world: World, key: string, level: Level, spot: string, games: number): Aim {
  if (!goalsOn(world)) return 'team'
  const g = LEVEL_GOALS[level]
  let u = spread(world.seed, games, 'aim', key, spot)
  for (const a of AIMS) { if ((u -= g[a]) < 0) return a }
  return 'team'
}

/** share만큼의 경기에서 참이 되는 고른 수열(내 선수의 연습 자리 차례) */
export const turnDue = (world: World, key: string, spot: string, games: number, share: number): boolean => spread(world.seed, games, 'turn', key, spot) < share

/** 3년 뒤 예상 종합 */
export function outlook(p: Player): number {
  let v = overall(p)
  for (let k = 0; k < 3; k++) v += ageDrift(p.age + k, 'contact') + aiDev(p.age + k)
  return v
}
/** 육성 몫을 받을 수 있는 나이 */
export const developing = (p: Player): boolean => p.age <= DEV_AGE
/** 상위 레벨 준비 점수: 지금 성적까지 본 평가에 40인 명단 가산 */
export const readiness = (world: World, teamId: string, id: string): number =>
  mgrMerit(world, id) + (world.forty[teamId]?.includes(id) ? FORTY_PREP_BONUS : 0)

export type Share = { total: number; team: number; dev: number; prep: number; best: boolean }

/**
 * 내 선수의 예상 선발 몫. 같은 포지션(투수는 선발 다섯 자리)의 건강한 경쟁자 사이에서 목적별로 앞서면 그 비중을 받는다.
 * 정규시즌 밖에서 면담해도 그 레벨의 비중으로 본다. me.role은 읽지 않는다(역할이 이 값으로 정해진다).
 */
export function expectedShare(world: World): Share {
  const { me } = world, p = world.players[me.playerId], pitcher = p.position === 'P'
  const pos = me.posSwitch ?? p.position, slots = pitcher ? ROTATION_SIZE : 1
  const rivals = world.clubs[clubKey(me.teamId, me.level)].map(id => world.players[id])
    .filter(x => x.id !== p.id && x.position === pos && world.status[x.id].il === null && !world.status[x.id].injury)
  const wins = (score: (x: Player) => number, pool = rivals) => pool.filter(x => score(x) > score(p)).length < slots
  const g = LEVEL_GOALS[me.level]
  const best = wins(x => Math.round(mgrMerit(world, x.id)))
  const young = rivals.filter(developing)
  const dev = developing(p) ? wins(outlook, young) : young.length < slots && best   // 젊은 선수가 없는 자리의 육성 몫은 가장 나은 선수가 뛴다
  const prep = wins(x => readiness(world, me.teamId, x.id))
  // 그 자리 1위가 아니어도 남은 타자 중 가장 나으면 지명타자로 팀 성적 몫을 받는다
  const share = { team: best || (!pitcher && isDh(world)) ? g.team : 0, dev: dev ? g.dev : 0, prep: prep ? g.prep : 0 }
  const sum = share.team + share.dev + share.prep
  // 덜 익은 주 포지션은 최소 몫의 차례가 돌아온다
  const learning = !pitcher && !!p.posSkill && ((p.posSkill as Record<string, number>)[pos] ?? GAME_SKILL_CAP) < GAME_SKILL_CAP
  return { ...share, total: learning ? Math.max(sum, MY_TURN.learning) : sum, best }
}

/** 포지션마다 1위를 뺀 건강한 타자 가운데 내가 가장 나은가(지명타자 자리) */
function isDh(world: World): boolean {
  const { me } = world
  const hit = world.clubs[clubKey(me.teamId, me.level)].map(id => world.players[id])
    .filter(x => x.position !== 'P' && world.status[x.id].il === null && !world.status[x.id].injury)
  const value = (x: Player) => mgrMerit(world, x.id) + hitterValue(x) * 1e-6
  const top = new Map<string, Player>()
  for (const x of hit) if (!top.has(x.position) || value(x) > value(top.get(x.position)!)) top.set(x.position, x)
  const starters = new Set([...top.values()].map(x => x.id))
  const left = hit.filter(x => !starters.has(x.id))
  return left.some(x => x.id === me.playerId) && left.every(x => value(x) <= value(world.players[me.playerId]))
}

/** 투수의 역할은 실제 로테이션과 불펜 보직에서 정한다 */
function pitcherRole(world: World): Role {
  const { me } = world, p = world.players[me.playerId], key = clubKey(me.teamId, me.level)
  const staff = world.clubs[key].map(id => world.players[id]).filter(x => x.position === 'P' && world.status[x.id].il === null && !world.status[x.id].injury)
  if (rotationOf(world, world.clubs[key]).some(x => x.id === p.id)) {
    const natural = staff.filter(x => x.pitch!.stamina > p.pitch!.stamina).length < ROTATION_SIZE
    if (developing(p) && !natural) return 'prospect'
    return staff.filter(x => mgrMerit(world, x.id) > mgrMerit(world, p.id)).length < 3 ? 'core' : 'ready'
  }
  const pen = world.pen?.[key]?.roles?.[p.id]
  if (pen === 'closer' || pen === 'setup') return 'ready'
  return developing(p) && me.level !== 'MLB' ? 'prospect' : 'specialist'
}

const ACTUAL = { min: 10, of: 30 }   // 실제 선발 비율을 믿는 최소 경기 수와 보는 최근 경기 수

/** 지금 팀에서 최근에 실제로 선발로 나간 비율. 스스로 쉰 경기와 결장은 빼고, 아직 몇 경기 안 됐거나 투수면 null */
export function actualShare(world: World): number | null {
  if (world.players[world.me.playerId].position === 'P') return null
  const log = stintLog(world).filter(e => !e.sat).slice(-ACTUAL.of)
  return log.length < ACTUAL.min ? null : log.filter(e => e.started).length / log.length
}

/** 팀 안의 역할: 실제 선발 비율을 따르고, 기록이 없으면 예상 몫으로 본다 */
export function shareRole(world: World): Role {
  if (world.players[world.me.playerId].position === 'P') return pitcherRole(world)
  const s = expectedShare(world), actual = actualShare(world), total = actual ?? s.total
  if ((actual !== null || s.best) && total >= 0.8 - 1e-9) return 'core'
  if (developing(world.players[world.me.playerId]) && s.dev > 0 && s.dev >= s.team && s.dev >= s.prep) return 'prospect'
  return total >= 0.4 - 1e-9 ? 'ready' : 'specialist'
}
