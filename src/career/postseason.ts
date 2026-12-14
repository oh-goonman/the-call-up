import { TEAMS } from '../data/teams'
import { endOfDay, playScheduledGame } from './day'
import type { ManagerCall, SideSnapshot } from './lineup'
import { weatherFor } from './schedule'
import { clubKey, type World } from './world'

export type Round = 'WC' | 'DS' | 'CS' | 'WS'
type League = 'AL' | 'NL'
export type Series = {
  round: Round; league: League | 'MLB'; high: string; low: string | null   // low null: 상대 미정
  wins: { high: number; low: number }; need: number; games: number; winner: string | null
}
export type PostseasonState = { seeds: Record<League, string[]>; round: Round | 'done'; series: Series[]; champion: string | null; eliminated: string[] }

const NEED: Record<Round, number> = { WC: 2, DS: 3, CS: 4, WS: 4 }
const HOME_PATTERN: Record<number, string> = { 1: 'H', 3: 'HHH', 5: 'HHLLH', 7: 'HHLLLHH' } // H = 높은 시드 홈

const standing = (w: World, id: string) => w.standings[clubKey(id, 'MLB')]
/** 승률 → 득실차 → 팀 id 순. 앞설수록 작은 값. */
const better = (w: World) => (a: string, b: string) => {
  const sa = standing(w, a), sb = standing(w, b)
  return sb.w / (sb.w + sb.l || 1) - sa.w / (sa.w + sa.l || 1) || sb.rs - sb.ra - (sa.rs - sa.ra) || (a < b ? -1 : a > b ? 1 : 0)
}

const mk = (round: Round, league: Series['league'], high: string, low: string): Series =>
  ({ round, league, high, low, wins: { high: 0, low: 0 }, need: NEED[round], games: 0, winner: null })

export function seedPostseason(world: World): PostseasonState {
  const cmp = better(world)
  const seeds = {} as Record<League, string[]>
  const series: Series[] = []
  for (const lg of ['AL', 'NL'] as const) {
    const teams = TEAMS.filter(t => t.league === lg)
    const winners = (['East', 'Central', 'West'] as const).map(d => teams.filter(t => t.division === d).map(t => t.id).sort(cmp)[0]).sort(cmp)
    const rest = teams.map(t => t.id).filter(id => !winners.includes(id)).sort(cmp).slice(0, 3)
    seeds[lg] = [...winners, ...rest]
    series.push(mk('WC', lg, seeds[lg][2], seeds[lg][5]), mk('WC', lg, seeds[lg][3], seeds[lg][4]))
  }
  return { seeds, round: 'WC', series, champion: null, eliminated: [] }
}

/** 이 시리즈의 다음 경기 홈·원정. */
export function seriesGame(s: Pick<Series, 'high' | 'low' | 'need' | 'games'>): { home: string; away: string } {
  const homeIsHigh = HOME_PATTERN[2 * s.need - 1][s.games] === 'H'
  return homeIsHigh ? { home: s.high, away: s.low! } : { home: s.low!, away: s.high }
}

export const postseasonTeams = (s: PostseasonState): string[] => [...s.seeds.AL, ...s.seeds.NL]

/** 지금 라운드가 모두 끝났으면 다음 라운드 시리즈를 만든다(월드시리즈가 끝나면 챔피언을 정한다). */
function advance(world: World, st: PostseasonState): void {
  const cur = st.series.filter(s => s.round === st.round)
  if (cur.some(s => s.winner === null)) return
  const next: Series[] = []
  if (st.round === 'WC') {
    for (const lg of ['AL', 'NL'] as const) {
      const sd = st.seeds[lg], w = (hi: string) => cur.find(s => s.league === lg && s.high === hi)!.winner!
      next.push(mk('DS', lg, sd[0], w(sd[3])), mk('DS', lg, sd[1], w(sd[2])))
    }
    st.round = 'DS'
  } else if (st.round === 'DS') {
    for (const lg of ['AL', 'NL'] as const) {
      const [a, b] = cur.filter(s => s.league === lg).map(s => s.winner!).sort((x, y) => st.seeds[lg].indexOf(x) - st.seeds[lg].indexOf(y))
      next.push(mk('CS', lg, a, b))
    }
    st.round = 'CS'
  } else if (st.round === 'CS') {
    const [hi, lo] = cur.map(s => s.winner!).sort(better(world))
    next.push(mk('WS', 'MLB', hi, lo))
    st.round = 'WS'
  } else {
    st.champion = cur[0].winner; st.round = 'done'
  }
  st.series.push(...next)
}

/** 포스트시즌 하루: 진행 중인 시리즈마다 한 경기(비 오면 그 시리즈는 쉼). 월드시리즈가 끝나면 finished. */
export function playPostseasonDay(world: World, o: { call?: ManagerCall; mySide?: SideSnapshot } = {}): { finished: boolean } {
  const st = world.postseason
  if (!st) throw new Error('포스트시즌이 시작되지 않았습니다')
  if (st.round === 'done') return { finished: true }
  const day = world.dayIndex
  const played = new Set<string>()
  for (const s of st.series.filter(x => x.round === st.round && x.winner === null)) {
    const g = { level: 'MLB' as const, ...seriesGame(s) }
    const homeIsHigh = g.home === s.high
    if (weatherFor(world.seed, world.year, day, g, false, world.calendar).rain) continue
    const out = playScheduledGame(world, g, day, { makeup: false, postseason: true, call: o.call, mySide: o.mySide }) // 내 팀 쪽에만 적용된다
    if (!out) throw new Error(`포스트시즌 경기를 할 수 없습니다: ${g.home} vs ${g.away}`)
    for (const id of [...Object.keys(out.result.batting), ...Object.keys(out.result.pitching)]) played.add(id)
    const homeWon = out.result.homeRuns > out.result.awayRuns
    const highWon = homeWon === homeIsHigh
    s.games++
    if (highWon) s.wins.high++; else s.wins.low++
    if (s.wins.high === s.need || s.wins.low === s.need) {
      s.winner = highWon ? s.high : s.low
      st.eliminated.push(highWon ? s.low! : s.high)
    }
  }
  endOfDay(world, played)
  world.dayIndex++
  advance(world, st)
  return { finished: (st.round as Round | 'done') === 'done' } // advance()가 st.round를 바꿨다
}
