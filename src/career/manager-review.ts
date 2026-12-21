import { NAMES } from '../data/names'
import { teamDisplayName, TEAMS } from '../data/teams'
import { npcOf } from '../npc/state'
import { createRng, hashSeed, pick, type Rng } from '../sim/rng'
import type { CareerEvent } from './events'
import { notMine } from './events'
import type { Note } from './news'
import { overall } from './overall'
import { postseasonTeams } from './postseason'
import { styleWeights, DOMAINS, frontOf, generateManagerStyle, managerOf, type Era, type FrontStyle, type ManagerStyle } from './staff'
import { mlbPct } from './standings'
import { clubKey, type World } from './world'

/**
 * 프런트가 감독을 평가해 경질하고 새 감독을 앉힌다. 한 달에 한 번(시즌 중)과 정규시즌이 끝날 때 본다.
 * 평가는 전력으로 본 기대 승률에 실제 승률이 얼마나 못 미쳤는가이고, 감독 성향은 평가에 쓰지 않는다. 난수는 모두 시드에서 나온다.
 */
export type ReviewParams = {
  patience: number  // 클수록 나쁜 성적을 더 참는다(점수 단위)
  monthly: number   // 시즌 중 월간 평가에서 경질하는 정도의 배수. 시즌 끝에는 모두 같다
}
const RAW: Record<FrontStyle, ReviewParams> = {
  winNow:      { patience: -0.015, monthly: 1.3 },
  rebuild:     { patience: 0.02,   monthly: 0.7 },
  develop:     { patience: 0.015,  monthly: 0.7 },
  data:        { patience: 0,      monthly: 1.0 },
  traditional: { patience: 0.005,  monthly: 0.3 },   // 시즌 중에는 좀처럼 바꾸지 않는다
  bigMarket:   { patience: -0.015, monthly: 1.3 },
  smallMarket: { patience: 0.005,  monthly: 1.0 },
}
function normalized(): Record<FrontStyle, ReviewParams> {
  const w = styleWeights(), total = Object.values(w).reduce((a, b) => a + b, 0), styles = Object.keys(RAW) as FrontStyle[]
  const mean = (k: keyof ReviewParams) => styles.reduce((s, st) => s + RAW[st][k] * w[st], 0) / total
  const out = {} as Record<FrontStyle, ReviewParams>
  for (const st of styles) out[st] = { patience: RAW[st].patience - mean('patience'), monthly: RAW[st].monthly / mean('monthly') }
  return out
}
export const FRONT_REVIEW = normalized()

export const FIRE_CENTER = -0.072     // 이 점수에서 경질 확률이 절반(월간은 monthly 배수 전)이다
export const FIRE_SCALE = 0.015
export const FIRE_MONTHLY = 0.4
const CONFIDENCE_GAMES = 40         // 경기 수가 이만큼일 때 성적을 절반만 믿는다
const PROTECT_GAMES = 60            // 선임 뒤 이 경기 수 동안은 월간 평가에서 경질하지 않는다
const PROTECT_END = 40
const PLAYOFF_BONUS = 0.02
const POOL_MAX = 20, CANDIDATES = 5, FROM_POOL = 2

/** 구단 전력(메이저 선수 능력 평균)으로 본 기대 승률. 리그 평균 0.5 */
export function expectedPcts(world: World): Record<string, number> {
  const str = TEAMS.map(t => ({ id: t.id, v: world.clubs[clubKey(t.id, 'MLB')].reduce((s, id) => s + overall(world.players[id]), 0) / Math.max(1, world.clubs[clubKey(t.id, 'MLB')].length) }))
  const mean = str.reduce((s, x) => s + x.v, 0) / str.length, sd = Math.sqrt(str.reduce((s, x) => s + (x.v - mean) ** 2, 0) / str.length) || 1
  return Object.fromEntries(str.map(x => [x.id, 0.5 + Math.max(-0.1, Math.min(0.1, (x.v - mean) / sd * 0.04))]))
}

const gamesOf = (world: World, teamId: string): number => { const s = world.standings[clubKey(teamId, 'MLB')]; return s.w + s.l }

const FLOW_WEIGHT = 0.08, INJURY_RELIEF = 0.15

/** 최근 10경기 흐름: 평균 승률 0.5와의 차에 가중한다. 10경기가 안 되면 0 */
function recentFlow(world: World, teamId: string): number {
  const last = world.standings[clubKey(teamId, 'MLB')].last ?? ''
  return last.length < 10 ? 0 : ((last.match(/W/g)?.length ?? 0) / 10 - 0.5) * FLOW_WEIGHT
}

/** 주전급이 다쳐 빠진 몫만큼 성적을 너그럽게 본다(전력 가치로 가중). 기대 승률은 다친 선수까지 넣어 계산하므로 그만큼 보태 준다 */
function injuryRelief(world: World, teamId: string): number {
  let all = 0, lost = 0
  for (const id of world.clubs[clubKey(teamId, 'MLB')]) {
    const v = Math.max(0, overall(world.players[id]) - 45), s = world.status[id]
    all += v; if (s.injury !== null || s.il !== null) lost += v
  }
  return all ? lost / all * INJURY_RELIEF : 0
}

/** 성적 점수: (실제 − 기대 승률)을 경기 수만큼 믿는다. 낮을수록 경질에 가깝다 */
export function reviewScore(world: World, teamId: string, expect: number): number {
  const g = gamesOf(world, teamId)
  return g ? (mlbPct(world, teamId) - expect) * g / (g + CONFIDENCE_GAMES) + recentFlow(world, teamId) + injuryRelief(world, teamId) : 0
}

export function fireChance(score: number, patience: number, scale = 1): number {
  return Math.min(1, scale / (1 + Math.exp((score - (FIRE_CENTER - patience)) / FIRE_SCALE)))
}

/** 새로 맞을 후보 한 명: 풀의 감독이거나 새로 만든 감독 */
type Candidate = { name: string; style: ManagerStyle; fromPool: number }
function candidates(world: World, teamId: string, prev: ManagerStyle, count: number): Candidate[] {
  const pool = (world.managerPool ??= []), rng = createRng(hashSeed(world.seed, 'cand', teamId, world.year, count))
  const usable = pool.map((m, i) => ({ m, i })).filter(x => x.m.from !== teamId)
  const out: Candidate[] = []
  for (let k = 0; k < FROM_POOL && usable.length; k++) { const j = Math.floor(rng.next() * usable.length), [x] = usable.splice(j, 1); out.push({ name: x.m.name, style: x.m.style, fromPool: x.i }) }
  const names = NAMES.USA
  for (let k = 0; out.length < CANDIDATES; k++) out.push({ name: `${pick(rng, names.first)} ${pick(rng, names.last)}`, style: generateManagerStyle(world.seed, teamId, hashSeed(world.seed, 'cand', teamId, world.year, count, k) % 1e6, prev), fromPool: -1 })
  return out
}
const PREF: Partial<Record<FrontStyle, Era>> = { data: 'analytic', traditional: 'classic' }
const hirePick = (world: World, teamId: string, list: Candidate[], rng: Rng): Candidate => {
  const pref = PREF[frontOf(world, teamId).style]
  const w = list.map(c => 1 + (pref ? 0.5 * DOMAINS.filter(d => c.style[d] === pref).length : 0))
  let r = rng.next() * w.reduce((a, b) => a + b, 0)
  for (let i = 0; i < list.length; i++) { r -= w[i]; if (r <= 0) return list[i] }
  return list[list.length - 1]
}

/** 감독을 갈아 끼운다: 옛 감독은 풀로, 새 감독은 신뢰 50으로 시작한다. 새 감독의 이름을 돌려준다 */
export function replaceManager(world: World, teamId: string): { fired: string; hired: string } {
  const old = managerOf(world, teamId), fired = npcOf(world, 'manager', teamId).name
  const pool = (world.managerPool ??= [])
  pool.push({ name: fired, style: old.style, year: world.year, from: teamId })
  const list = candidates(world, teamId, old.style, old.n)
  const chosen = hirePick(world, teamId, list, createRng(hashSeed(world.seed, 'hire', teamId, world.year, old.n)))
  if (chosen.fromPool >= 0) pool.splice(chosen.fromPool, 1)
  world.managers![teamId] = { style: chosen.style, since: world.year, n: old.n + 1, from: gamesOf(world, teamId) }
  world.npcs[`${teamId}:manager`] = { name: chosen.name, trust: 50, memory: [] }
  while (pool.length > POOL_MAX) pool.shift()
  return { fired, hired: chosen.name }
}

/**
 * 구단 평가를 한 번 한다. 'month'는 시즌 중 월간, 'end'는 정규시즌 직후다.
 * 내 팀의 일이면 하루 알림에 남고, 다른 팀 일은 소식으로만 남는다.
 */
export function reviewManagers(world: World, when: 'month' | 'end', note: Note, events: CareerEvent[]): string[] {
  const expect = expectedPcts(world), done: string[] = []
  const po = when === 'end' && world.postseason ? new Set(postseasonTeams(world.postseason)) : new Set<string>()
  for (const t of TEAMS) {
    const m = managerOf(world, t.id), fr = frontOf(world, t.id), rv = FRONT_REVIEW[fr.style]
    if (when === 'end') {
      const pct = mlbPct(world, t.id)
      fr.lows = pct < 0.45 ? (fr.lows ?? 0) + 1 : 0
      if (fr.style === 'winNow' && fr.lows >= 3 && createRng(hashSeed(world.seed, 'rebuildShift', t.id, world.year)).next() < 0.5) { fr.style = 'rebuild'; fr.lows = 0; fr.since = world.year }
    }
    const g = gamesOf(world, t.id)
    if (g - (m.since === world.year ? m.from ?? 0 : 0) < (when === 'month' ? PROTECT_GAMES : PROTECT_END)) continue
    const score = reviewScore(world, t.id, expect[t.id]) + (po.has(t.id) ? PLAYOFF_BONUS : 0)
    const roll = createRng(hashSeed(world.seed, 'fire', t.id, world.year, when === 'month' ? g : 999)).next()
    if (roll >= fireChance(score, rv.patience, when === 'month' ? FIRE_MONTHLY * rv.monthly : 1)) continue
    const { fired, hired } = replaceManager(world, t.id), team = teamDisplayName(t.id, 'MLB')
    note('news', `${team}, ${fired} 감독 경질 — 새 감독에 ${hired} 선임`)
    if (t.id !== world.me.teamId) notMine(events)
    done.push(t.id)
  }
  return done
}
