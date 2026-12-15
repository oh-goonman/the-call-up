import { TEAMS } from '../data/teams'
import { byId } from '../util'
import { clubKey, type Standing, type World } from './world'

export const winPct = (s: Standing): number => (s.w + s.l ? s.w / (s.w + s.l) : 0)
export const mlbPct = (world: World, id: string): number => winPct(world.standings[clubKey(id, 'MLB')])

/** 승률 → 득실차 → 팀 id 순. 앞설수록 작은 값 */
export const byRecord = (of: (id: string) => Standing) => (a: string, b: string): number => {
  const x = of(a), y = of(b)
  return winPct(y) - winPct(x) || y.rs - y.ra - (x.rs - x.ra) || byId(a, b)
}
export const mlbRecord = (world: World) => byRecord(id => world.standings[clubKey(id, 'MLB')])

/** 리그의 포스트시즌 구도. divisions는 지구별 순위, winners는 지구 1위 셋(순위순), rest는 나머지 팀의 순위(앞 셋이 와일드카드) */
export function leagueField(world: World, league: 'AL' | 'NL'): { divisions: string[][]; winners: string[]; rest: string[] } {
  const cmp = mlbRecord(world), teams = TEAMS.filter(t => t.league === league)
  const divisions = (['East', 'Central', 'West'] as const).map(d => teams.filter(t => t.division === d).map(t => t.id).sort(cmp))
  const winners = divisions.map(d => d[0]).sort(cmp)
  const rest = teams.map(t => t.id).filter(id => !winners.includes(id)).sort(cmp)
  return { divisions, winners, rest }
}
