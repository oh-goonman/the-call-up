import { NAMES } from '../data/names'
import { TEAMS } from '../data/teams'
import { createRng, hashSeed, pick, type Rng } from '../sim/rng'
import { npcOf } from '../npc/state'
import { coachOf, frontOf, generateCoachStyle, styleWeights, type CoachStyle, type FrontStyle } from './staff'
import type { World } from './world'

/**
 * 코치 교체(구단마다 코치 한 명). 비시즌 2주차 조직 재편에서 구단마다 한 번 따진다.
 * 교체될 확률 = 감독이 바뀐 구단 40% + 승률 .45 미만이 2시즌 이상 이어진 구단 25% + 자연 이직 4%를 서로 따로 맞은 것으로 합친 값에 프런트 성향 배수.
 * 옛 코치는 풀로 가고, 새 코치는 풀 2명과 새로 만든 3명 가운데 프런트 성향에 맞게 뽑는다.
 */
export const COACH_TURNOVER = { afterManager: 0.4, slump: 0.25, natural: 0.04, slumpSeasons: 2, poolMax: 20, candidates: 5, fromPool: 2 }
const RAW: Record<FrontStyle, number> = { winNow: 1.2, rebuild: 1, develop: 1, data: 1.2, traditional: 0.6, bigMarket: 1.2, smallMarket: 1 }
/** 프런트 성향 배수를 구단 수로 가중한 리그 평균이 1이 되게 맞춘다 */
const MULT = (() => {
  const w = styleWeights(), total = Object.values(w).reduce((a, b) => a + b, 0), styles = Object.keys(RAW) as FrontStyle[]
  const mean = styles.reduce((s, st) => s + RAW[st] * w[st], 0) / total
  return Object.fromEntries(styles.map(st => [st, RAW[st] / mean])) as Record<FrontStyle, number>
})()

/** 그 구단의 코치가 이번 조직 재편에서 바뀔 확률 */
export function turnoverChance(world: World, teamId: string): number {
  const fr = frontOf(world, teamId), t = COACH_TURNOVER
  const keep = (1 - (world.coachDue?.includes(teamId) ? t.afterManager : 0)) * (1 - ((fr.lows ?? 0) >= t.slumpSeasons ? t.slump : 0)) * (1 - t.natural)
  return Math.min(1, (1 - keep) * MULT[fr.style])
}

type Candidate = { name: string; style: CoachStyle; fromPool: number }
const PREF = (front: FrontStyle) => ({ era: front === 'data' ? 'analytic' : front === 'traditional' ? 'classic' : null, focus: front === 'rebuild' ? 'youth' : front === 'winNow' ? 'veteran' : null })

function candidates(world: World, teamId: string, prev: CoachStyle, n: number, front: FrontStyle): Candidate[] {
  const pool = (world.coachPool ??= []), rng = createRng(hashSeed(world.seed, 'coachcand', teamId, world.year, n))
  const usable = pool.map((c, i) => ({ c, i })).filter(x => x.c.from !== teamId)
  const out: Candidate[] = []
  for (let k = 0; k < COACH_TURNOVER.fromPool && usable.length; k++) { const j = Math.floor(rng.next() * usable.length), [x] = usable.splice(j, 1); out.push({ name: x.c.name, style: x.c.style, fromPool: x.i }) }
  for (let k = 0; out.length < COACH_TURNOVER.candidates; k++) {
    const names = NAMES.USA
    out.push({ name: `${pick(rng, names.first)} ${pick(rng, names.last)}`, style: generateCoachStyle(world.seed, teamId, hashSeed(world.seed, 'coachcand', teamId, world.year, n, k) % 1e6, front, prev), fromPool: -1 })
  }
  return out
}

function hire(list: Candidate[], front: FrontStyle, rng: Rng): Candidate {
  const pref = PREF(front)
  const w = list.map(c => 1 + 0.5 * ((pref.era ? [c.style.hitting, c.style.pitching].filter(e => e === pref.era).length : 0) + (pref.focus && c.style.focus === pref.focus ? 1 : 0)))
  let r = rng.next() * w.reduce((a, b) => a + b, 0)
  for (let i = 0; i < list.length; i++) { r -= w[i]; if (r <= 0) return list[i] }
  return list[list.length - 1]
}

/** 코치를 갈아 끼운다: 옛 코치는 풀로, 새 코치는 신뢰 50으로 시작한다. 옛·새 코치 이름을 돌려준다 */
export function replaceCoach(world: World, teamId: string): { fired: string; hired: string } {
  const old = coachOf(world, teamId), fired = npcOf(world, 'coach', teamId).name, front = frontOf(world, teamId).style
  const pool = (world.coachPool ??= [])
  pool.push({ name: fired, style: old.style, year: world.year, from: teamId })
  const chosen = hire(candidates(world, teamId, old.style, old.n, front), front, createRng(hashSeed(world.seed, 'coachhire', teamId, world.year, old.n)))
  if (chosen.fromPool >= 0) pool.splice(chosen.fromPool, 1)
  world.coaches![teamId] = { style: chosen.style, since: world.year, n: old.n + 1 }
  world.npcs[`${teamId}:coach`] = { name: chosen.name, trust: 50, memory: [] }
  while (pool.length > COACH_TURNOVER.poolMax) pool.shift()
  return { fired, hired: chosen.name }
}

/** 조직 재편: 30개 구단이 코치를 바꿀지 따진다. 바뀐 구단 id를 돌려주고 감독 교체 표시를 지운다 */
export function reviewCoaches(world: World): { teamId: string; fired: string; hired: string }[] {
  const out: { teamId: string; fired: string; hired: string }[] = []
  for (const t of TEAMS) {
    if (createRng(hashSeed(world.seed, 'coachfire', t.id, world.year)).next() >= turnoverChance(world, t.id)) continue
    out.push({ teamId: t.id, ...replaceCoach(world, t.id) })
  }
  world.coachDue = []
  return out
}
