import { shiftLean } from './policy-ai'
import { TEAMS } from '../data/teams'
import { createRng, hashSeed, type Rng } from '../sim/rng'
import { overall } from './overall'
import { cbtTax, effectiveBudget, payroll } from './market'
import { LEVEL_MEAN } from './generate'
import { frontOf, marketOf, type FrontStyle } from './staff'
import { mlbPct } from './standings'
import { clubKey, type World } from './world'
import { LEVELS } from '../data/teams'
import { leanEventTeam } from './leanings'

/**
 * 프런트 성향은 시간이 지나며 바뀐다. 시즌이 끝날 때 구단마다 한 번 보고, 그 성향이 바뀌기 쉬운 조건이 몇 개 맞는지에 따라 확률로 바뀐다.
 * 어디로 바뀌는지는 성향마다 주 경로와 보조 경로가 있다. 한 번 바뀌면 일정 시즌은 다시 바뀌지 않는다.
 * 큰 시장·작은 시장 구단은 시장형(빅마켓·스몰마켓)으로 돌아오는 길이 있어서 성향 분포가 한쪽으로 쏠리지 않는다.
 */
export type ShiftMetrics = {
  coreAge: number     // 핵심 선수(야수 9·투수 5) 평균 나이
  expect: number      // 전력으로 본 기대 승률
  pct: number         // 올 시즌 승률
  playoff: boolean
  payRatio: number    // (연봉 총액 + 사치세) / 쓰려는 예산
  payDrop: number     // 지난 시즌 말보다 연봉 총액이 줄어든 비율
  young: number       // 25세 이하이면서 평균 이상인 메이저 선수 수
  farm: number        // 마이너의 쓸 만한 23세 이하 유망주 수
  reliance: number    // 핵심 선수 가운데 25세 이하 비율
  lows: number        // 연속 승률 0.45 미만 시즌 수
  misses: number      // 연속 기대는 했는데 포스트시즌에 못 오른 시즌 수
  tenure: number      // 지금 성향을 가진 시즌 수
}
export const MIN_TENURE = 3
const P = { none: 0.015, one: 0.12, many: 0.25, dataHazard: 0.05, dataTraditional: 0.05, marketReturn: 0.15, mainShare: 0.7 }

/** 성향이 바뀔 수 있는 조건: 맞는 것의 이름을 돌려준다 */
const TRIGGERS: Record<FrontStyle, (m: ShiftMetrics) => string[]> = {
  winNow:      m => [m.misses >= 2 && 'fail', m.coreAge >= 31 && 'old', m.payRatio >= 1 && 'burden'].filter(Boolean) as string[],
  rebuild:     m => [m.young >= 4 && 'young', m.expect >= 0.5 && 'stronger', m.pct >= 0.5 && 'competitive'].filter(Boolean) as string[],
  develop:     m => [m.farm <= 3 && 'grown', m.coreAge >= 27 && m.coreAge <= 30 && 'prime'].filter(Boolean) as string[],
  data:        () => [],
  traditional: m => [m.playoff && m.coreAge >= 30 && 'success', m.lows >= 3 && 'slump', m.tenure >= 15 && 'generation'].filter(Boolean) as string[],
  bigMarket:   m => [m.expect >= 0.5 && 'pressure', m.payRatio >= 0.9 && 'rich'].filter(Boolean) as string[],
  smallMarket: m => [m.payDrop >= 0.08 && 'loss', m.reliance >= 0.35 && 'prospects', m.payRatio <= 0.85 && 'limited'].filter(Boolean) as string[],
}
const ROUTES: Record<FrontStyle, { main: FrontStyle[]; side: FrontStyle[] }> = {
  winNow:      { main: ['develop', 'data'], side: ['rebuild'] },
  rebuild:     { main: ['develop'], side: ['data', 'winNow'] },
  develop:     { main: ['winNow'], side: ['data', 'rebuild'] },
  data:        { main: [], side: [] },
  traditional: { main: ['winNow', 'develop'], side: ['data'] },
  bigMarket:   { main: ['winNow'], side: ['data', 'develop'] },
  smallMarket: { main: ['develop', 'rebuild'], side: ['data'] },
}
const pickOf = (rng: Rng, xs: FrontStyle[]): FrontStyle => xs[Math.floor(rng.next() * xs.length)]

/** 데이터형은 팀 상황을 보고 방향을 고른다 */
function situational(m: ShiftMetrics, rng: Rng): FrontStyle {
  if (rng.next() < P.dataTraditional) return 'traditional'
  if (m.expect >= 0.5 && m.pct >= 0.5) return 'winNow'
  if (m.coreAge >= 30.5) return 'rebuild'
  return 'develop'
}

/** 한 구단의 다음 성향. 바뀌지 않으면 null. 난수는 인자로 받아 결정성을 호출한 쪽이 지킨다 */
export function nextStyle(style: FrontStyle, m: ShiftMetrics, market: 'big' | 'mid' | 'small', rng: Rng, lean: 'winNow' | 'rebuild' | null = null): FrontStyle | null {
  if (m.tenure < MIN_TENURE) return null
  const marketStyle: FrontStyle | null = market === 'big' ? 'bigMarket' : market === 'small' ? 'smallMarket' : null
  // 시장형으로 돌아오는 길: 큰 시장은 돈을 쓸 때, 작은 시장은 아낄 때
  if (marketStyle && style !== marketStyle && rng.next() < P.marketReturn && (market === 'big' ? m.payRatio >= 0.95 : m.payRatio <= 0.9)) return marketStyle
  if (style === 'data') return rng.next() < P.dataHazard ? situational(m, rng) : null
  const route = ROUTES[style], toward = lean && lean !== style && [...route.main, ...route.side].includes(lean)
  const n = TRIGGERS[style](m).length + (toward ? 1 : 0)   // 월간 회의 방침이 그쪽으로 기울었으면 전환 조건을 하나 더 맞춘 것으로 본다
  if (rng.next() >= (n >= 2 ? P.many : n === 1 ? P.one : P.none)) return null
  const side = route.side.length && rng.next() >= P.mainShare
  const to = toward && rng.next() < 0.6 ? lean! : pickOf(rng, side ? route.side : route.main)
  return to === style ? null : to
}

const coreOf = (world: World, teamId: string): { age: number; reliance: number } => {
  const mlb = world.clubs[clubKey(teamId, 'MLB')].map(id => world.players[id])
  const best = (pitch: boolean, n: number) => mlb.filter(p => (p.position === 'P') === pitch).sort((a, b) => overall(b) - overall(a)).slice(0, n)
  const core = [...best(false, 9), ...best(true, 5)]
  return { age: core.reduce((s, p) => s + p.age, 0) / Math.max(1, core.length), reliance: core.filter(p => p.age <= 25).length / Math.max(1, core.length) }
}

export function metricsOf(world: World, teamId: string, expect: number, playoff: boolean): ShiftMetrics {
  const fr = frontOf(world, teamId), mlb = world.clubs[clubKey(teamId, 'MLB')].map(id => world.players[id]), core = coreOf(world, teamId)
  const pay = payroll(world, teamId), budget = effectiveBudget(world, teamId) || 1, pct = mlbPct(world, teamId)
  const farm = LEVELS.filter(l => l !== 'MLB').flatMap(l => world.clubs[clubKey(teamId, l)].map(id => ({ p: world.players[id], l })))
    .filter(x => x.p.position !== 'P' || true).filter(x => x.p.age <= 23 && overall(x.p) >= LEVEL_MEAN[x.l] + 4).length
  return {
    coreAge: core.age, expect, pct, playoff, payRatio: (pay + cbtTax(world, teamId)) / budget,
    payDrop: fr.pay ? Math.max(0, (fr.pay - pay) / fr.pay) : 0,
    young: mlb.filter(p => p.age <= 25 && overall(p) >= 50).length, farm, reliance: core.reliance,
    lows: fr.lows ?? 0, misses: fr.misses ?? 0, tenure: world.year - fr.since,
  }
}

/** 정규시즌이 끝날 때 한 번: 모든 구단의 연속 기록을 갱신하고 성향을 바꾼다. 소식은 남기지 않는다(성향은 밖에 보이지 않는다) */
export function shiftFronts(world: World, playoffTeams: Set<string>, expect: Record<string, number>): string[] {
  const changed: string[] = []
  for (const t of TEAMS) {
    const fr = frontOf(world, t.id), pct = mlbPct(world, t.id), playoff = playoffTeams.has(t.id)
    fr.lows = pct < 0.45 ? (fr.lows ?? 0) + 1 : 0
    fr.misses = expect[t.id] >= 0.52 && !playoff ? (fr.misses ?? 0) + 1 : 0
    const m = metricsOf(world, t.id, expect[t.id], playoff)
    const to = nextStyle(fr.style, m, marketOf(t.id), createRng(hashSeed(world.seed, 'frontShift', t.id, world.year)), shiftLean(world, t.id))
    fr.pay = payroll(world, t.id)
    if ((fr.misses ?? 0) >= 2) leanEventTeam(world, t.id, 'missRepeat')   // 기대에 못 미치고 포스트시즌에 못 간 해가 거듭된다
    if (to) { fr.style = to; fr.since = world.year; fr.lows = 0; fr.misses = 0; changed.push(t.id); if (to === 'rebuild') leanEventTeam(world, t.id, 'rebuild') }
  }
  return changed
}
