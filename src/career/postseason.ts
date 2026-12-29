import { teamDisplayName } from '../data/teams'
import { endOfDay, isMine, myReport, playScheduledGame, rainReport, type DayReport, type MyGameReport } from './day'
import type { ManagerCall, SideSnapshot } from './lineup'
import { weatherFor } from './schedule'
import { leagueField, mlbRecord } from './standings'
import { addNews, type World } from './world'
import { leanEventTeam } from './leanings'
import { crownChampion } from './lean-season'
import { seriesWon } from './club-news'

export type Round = 'WC' | 'DS' | 'CS' | 'WS'
type League = 'AL' | 'NL'
export type Series = {
  round: Round; league: League | 'MLB'; high: string; low: string | null   // low null: 상대 미정
  wins: { high: number; low: number }; need: number; games: number; winner: string | null
  rest?: number // 남은 휴식일(라운드 사이, 구장 이동)
}
export type PostseasonState = { seeds: Record<League, string[]>; round: Round | 'done'; series: Series[]; champion: string | null; eliminated: string[] }

const NEED: Record<Round, number> = { WC: 2, DS: 3, CS: 4, WS: 4 }
const NEXT: Record<Round, Round | null> = { WC: 'DS', DS: 'CS', CS: 'WS', WS: null }
export const ROUND_KO = { WC: '와일드카드', DS: '디비전시리즈', CS: '챔피언십시리즈', WS: '월드시리즈', done: '종료' } as const
const HOME_PATTERN: Record<number, string> = { 1: 'H', 3: 'HHH', 5: 'HHLLH', 7: 'HHLLLHH' } // H = 높은 시드 홈

const mk = (round: Round, league: Series['league'], high: string, low: string): Series =>
  ({ round, league, high, low, wins: { high: 0, low: 0 }, need: NEED[round], games: 0, winner: null, rest: 1 })

export function seedPostseason(world: World): PostseasonState {
  const seeds = {} as Record<League, string[]>
  const series: Series[] = []
  for (const lg of ['AL', 'NL'] as const) {
    const { winners, rest } = leagueField(world, lg)
    seeds[lg] = [...winners, ...rest.slice(0, 3)]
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
    const [hi, lo] = cur.map(s => s.winner!).sort(mlbRecord(world))
    next.push(mk('WS', 'MLB', hi, lo))
    st.round = 'WS'
  } else {
    st.champion = cur[0].winner; st.round = 'done'
    if (st.champion) crownChampion(world, st.champion)
    for (const t of [cur[0].high, cur[0].low]) if (t && t !== st.champion) leanEventTeam(world, t, 'runnerUp')   // 결승에서 졌다
  }
  st.series.push(...next)
}

/** 끝난 라운드의 시리즈 결과를 MLB 탭에 올린다 */
function postRound(world: World, st: PostseasonState, round: Round): void {
  const lines = st.series.filter(s => s.round === round).map(s => {
    const [won, lost] = s.winner === s.high ? [s.high, s.low!] : [s.low!, s.high]
    return `${teamDisplayName(won, 'MLB')} ${s.need} - ${Math.min(s.wins.high, s.wins.low)} ${teamDisplayName(lost, 'MLB')}`
  })
  addNews(world, `${ROUND_KO[round]}가 끝났습니다`, 'office', false, { title: `${world.year}시즌 ${ROUND_KO[round]} 결과`, lines })
}

/** 포스트시즌 하루: 진행 중인 시리즈마다 한 경기(비 오면 그 시리즈는 쉼). 월드시리즈가 끝나면 finished. */
export function playPostseasonDay(world: World, o: { call?: ManagerCall; mySide?: SideSnapshot } = {}): { finished: boolean; report?: DayReport } {
  const st = world.postseason
  if (!st) throw new Error('포스트시즌이 시작되지 않았습니다')
  if (st.round === 'done') return { finished: true }
  const day = world.dayIndex
  const played = new Set<string>()
  let games = 0, postponed = 0, myGame: MyGameReport | null = null
  for (const s of st.series.filter(x => x.round === st.round && x.winner === null)) {
    if (s.rest) { s.rest--; continue }
    const g = { level: 'MLB' as const, ...seriesGame(s) }
    const homeIsHigh = g.home === s.high
    const weather = weatherFor(world.seed, world.year, day, g, false, world.calendar)
    if (weather.rain) {
      postponed++
      if (isMine(world, g)) myGame = rainReport(g, weather)
      continue
    }
    const out = playScheduledGame(world, g, day, { makeup: false, postseason: true, call: o.call, mySide: o.mySide }) // 내 팀 쪽에만 적용된다
    if (!out) throw new Error(`포스트시즌 경기를 할 수 없습니다: ${g.home} vs ${g.away}`)
    games++
    if (isMine(world, g)) myGame = myReport(world, g, out, 9, true)
    for (const id of [...Object.keys(out.result.batting), ...Object.keys(out.result.pitching)]) played.add(id)
    const homeWon = out.result.homeRuns > out.result.awayRuns
    const highWon = homeWon === homeIsHigh
    s.games++
    if (highWon) s.wins.high++; else s.wins.low++
    if (s.wins.high === s.need || s.wins.low === s.need) {
      s.winner = highWon ? s.high : s.low
      st.eliminated.push(highWon ? s.low! : s.high)
      if (s.winner === world.me.teamId) seriesWon(world, highWon ? s.low! : s.high, NEXT[s.round] ? ROUND_KO[NEXT[s.round]!] : null)
    } else if (seriesGame(s).home !== g.home) s.rest = 1 // 다음 경기 구장으로 이동
  }
  endOfDay(world, played)
  world.dayIndex++
  const round = st.round
  advance(world, st)
  if ((st.round as Round | 'done') !== round && round !== 'WS') postRound(world, st, round) // 월드시리즈는 우승 글이 따로 있다
  const report: DayReport | undefined = myGame ? { dayIndex: day, games, postponed, myGame, myInjury: null, myRecovered: false, display: true } : undefined
  return { finished: (st.round as Round | 'done') === 'done', report } // advance()가 st.round를 바꿨다
}
