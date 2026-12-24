import { TEAMS } from '../data/teams'
import { createRng, hashSeed } from '../sim/rng'
import { overall } from './overall'
import { raceOf } from './front-context'
import { leanEvent, leaningsOf } from './leanings'
import { clubKey, type World } from './world'

/**
 * AI 선수의 트레이드 요청. 화면에는 요청이 있었다는 소식을 내지 않고, 성사된 트레이드만 평소처럼 소식에 나온다.
 * 시즌 중 한 번(팀이 REQ_GAMES경기를 치른 뒤) 선수마다 요청할지 정하고, 구단당 한 명까지 받는다.
 * 요청한 선수는 이번 시즌의 트레이드 점검에서 우선 처리되고, 시즌이 끝날 때까지 성사되지 않으면 불만 사건이 된다.
 */
export const REQ_GAMES = 50
/** 요청하는 확률: 성향이 맞는 선수가 상황이 맞을 때. 성향이 다르면 낮고, 충성형일수록 잘 하지 않는다 */
export const REQ_P = { match: 0.5, mixed: 0.2 }
export const REQ_LOYALTY: Record<'loyal' | 'stay' | 'neutral', number> = { loyal: 0.2, stay: 0.6, neutral: 1 }
/** 요청한 선수는 불만이 쌓여 보내는 팀에게 이만큼(능력치 점수) 덜 가치 있다. 그만큼 더 못한 선수를 받아도 이득으로 친다 */
export const REQ_EASE = 3

const isHitter = (world: World, id: string): boolean => world.players[id].position !== 'P'
/** 불펜에서 중요하지 않은 보직(마무리·셋업이 아닌 투수): 선발이 아니고 이런 보직이면 능력에 비해 쓰임이 작다고 본다 */
const MINOR_ROLES = new Set(['middle', 'oneout', 'swing', 'long', 'opener', 'chase', 'mopup'])

/** 해마다 한 번, 팀이 충분히 경기를 치른 뒤 요청할 선수를 정한다 */
export function rollRequests(world: World): void {
  if (world.phase !== 'season' || world.tradeReqYear === world.year) return
  const games = (t: string): number => { const s = world.standings[clubKey(t, 'MLB')]; return s.w + s.l }
  if (!TEAMS.some(t => games(t.id) >= REQ_GAMES)) return
  world.tradeReqYear = world.year
  const mlbHitters = TEAMS.flatMap(t => world.clubs[clubKey(t.id, 'MLB')]).filter(id => isHitter(world, id))
  const ovs = mlbHitters.map(id => overall(world.players[id])).sort((a, b) => a - b), median = ovs[Math.floor(ovs.length / 2)] ?? 0
  const pitchers = TEAMS.flatMap(t => world.clubs[clubKey(t.id, 'MLB')]).filter(id => !isHitter(world, id))
  const pov = pitchers.map(id => overall(world.players[id])).sort((a, b) => a - b), pMedian = pov[Math.floor(pov.length / 2)] ?? 0
  for (const t of [...TEAMS].sort((a, b) => (a.id < b.id ? -1 : 1))) {
    const g = games(t.id)
    if (g < REQ_GAMES) continue
    const out = raceOf(world, t.id) === 'out'
    for (const id of [...world.clubs[clubKey(t.id, 'MLB')]].sort()) {
      const st = world.status[id], p = world.players[id]
      if (id === world.me.playerId || st.il !== null || st.rule5) continue
      const l = leaningsOf(world, id), ov = overall(p)
      // 출전 기회: 평균에 가까운 야수가 경기의 절반도 선발로 뛰지 못하거나, 평균 이상의 투수가 선발이 아니고 중요하지 않은 불펜 보직에 있다
      const gs = world.stats[id]?.gs ?? 0
      const benched = isHitter(world, id) ? ov >= median - 3 && gs < g * 0.5
        : ov >= pMedian && gs < g * 0.04 && MINOR_ROLES.has(world.pen?.[clubKey(t.id, 'MLB')]?.roles?.[id] ?? '')   // 투수: 선발이 아니고 중요하지 않은 불펜 보직인 평균 이상의 투수
      // 우승: 순위 경쟁에서 밀린 팀의 좋은 선수
      const stuck = out && ov >= median
      const want = (l.rival === 'playing' && benched) || (l.rival === 'title' && stuck) ? REQ_P.match
        : (l.rival === 'mixed' && (benched || stuck)) ? REQ_P.mixed : 0
      if (want === 0) continue
      if (createRng(hashSeed(world.seed, 'tradeReq', id, world.year)).next() < want * REQ_LOYALTY[l.loyalty]) { st.tradeReq = world.year; break }   // 구단당 한 명
    }
  }
}

/** 이번 시즌의 요청자 */
export const requesters = (world: World): string[] =>
  Object.entries(world.status).filter(([id, st]) => st.tradeReq === world.year && world.players[id]).map(([id]) => id).sort()

/** 지난 시즌에 성사되지 않은 요청은 불만이 된다(비시즌 첫 주). 요청은 모두 지운다 */
export function denyRequests(world: World): void {
  for (const [id, st] of Object.entries(world.status)) {
    if (st.tradeReq === undefined) continue
    delete st.tradeReq
    if (world.players[id]) leanEvent(world, id, 'requestDenied')
  }
}
