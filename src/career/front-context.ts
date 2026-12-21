import { TEAMS } from '../data/teams'
import { frontOf, type FrontStyle } from './staff'
import { leagueField, mlbPct } from './standings'
import { clubKey, type World } from './world'

/**
 * 성향은 늘 같은 방향으로 기울어 있지만, 구단은 순위와 시기에 따라 달라진다. 이 값이 성향 위에 얹히는 상황 보정이다.
 * 경쟁권(포스트시즌 마지노선 안팎)이면 지금 이기려고 쓰고, 탈락권이면 아끼고 미래를 본다.
 * 시즌 초(표본이 작을 때)는 모두 중립이다. 부상·정원·규정 같은 규칙이 늘 이 보정보다 앞선다.
 */
export type Race = 'contend' | 'mid' | 'out'
export type Context = {
  race: Race
  spend: number      // 연봉 여력에 곱한다
  margin: number     // FA 영입 마진에 더한다(음수면 적극적)
  swap: number       // AAA 선수가 MLB 선수를 밀어내는 마진에 곱한다(높을수록 베테랑을 지킨다)
  prospect: number   // 유망주를 치는 값에 곱한다
}
const CTX: Record<Race, Omit<Context, 'race'>> = {
  contend: { spend: 1.04, margin: -0.5, swap: 1.08, prospect: 0.92 },
  mid:     { spend: 1.00, margin: 0,    swap: 1.00, prospect: 1.00 },
  out:     { spend: 0.95, margin: 0.4,  swap: 0.92, prospect: 1.10 },
}
const MIN_GAMES = 20, CONTEND_AT = -0.01, OUT_AT = -0.045, CONF_GAMES = 30
const CAPITULATE_GAMES = 100  // 이때까지 탈락권이면 윈나우도 팔기 시작한다

const cache = new WeakMap<World, { key: string; races: Record<string, Race> }>()

/** 모든 구단의 순위권. 그날 한 번만 계산한다 */
function races(world: World): Record<string, Race> {
  const key = `${world.year}:${world.phase}:${world.dayIndex}:${world.offseasonWeek ?? 0}`
  const hit = cache.get(world)
  if (hit?.key === key) return hit.races
  const out: Record<string, Race> = {}
  for (const league of ['AL', 'NL'] as const) {
    const f = leagueField(world, league), six = [...f.winners, ...f.rest.slice(0, 3)]
    const cut = Math.min(...six.map(id => mlbPct(world, id)))
    for (const t of TEAMS.filter(t => t.league === league)) {
      const s = world.standings[clubKey(t.id, 'MLB')], g = s.w + s.l
      if (g < MIN_GAMES) { out[t.id] = 'mid'; continue }
      const d = (mlbPct(world, t.id) - cut) * (g / (g + CONF_GAMES))
      out[t.id] = d >= CONTEND_AT ? 'contend' : d <= OUT_AT ? 'out' : 'mid'
    }
  }
  cache.set(world, { key, races: out })
  return out
}

export const raceOf = (world: World, teamId: string): Race => races(world)[teamId] ?? 'mid'
export const contextOf = (world: World, teamId: string): Context => { const race = raceOf(world, teamId); return { race, ...CTX[race] } }

/** 지금 구단이 실제로 따르는 성향. 탈락이 굳어진 윈나우는 그 시즌 팔기에 나선다 */
export function actingStyle(world: World, teamId: string): FrontStyle {
  const style = frontOf(world, teamId).style, s = world.standings[clubKey(teamId, 'MLB')]
  return style === 'winNow' && s.w + s.l >= CAPITULATE_GAMES && raceOf(world, teamId) === 'out' ? 'rebuild' : style
}
