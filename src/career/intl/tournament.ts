import type { Nationality } from '../../data/teams'
import { simulateGame, type TeamGameSide } from '../../sim/game'
import { INDOOR } from '../../sim/weather'
import { afterGame, appeared, endOfDay, mySpot, type MyGameReport } from '../day'
import { applyManagerCall, buildSideFrom, restoreSide, type ManagerCall, type SideSnapshot } from '../lineup'
import { onRecovery } from '../medical'
import { INTL } from '../rules'
import { BIG_GAME_BOOST, mentalOf } from '../style'
import { conditionDelta } from '../status'
import { addBatting, addNews, addPitching, emptyStat, worldRng, type StatLine, type World } from '../world'
import { nationsFor, selectRosters, type Tournament } from './roster'

export type IntlGame = { home: Nationality; away: Nationality; runs?: [home: number, away: number] }
export type IntlState = {
  kind: Tournament; year: number; day: number           // day: 0부터
  stage: 'invite' | 'play'; nations: Nationality[]; groups: [Nationality[], Nationality[]]
  rosters: Partial<Record<Nationality, string[]>>; temps: string[]
  games: IntlGame[][]                                   // games[day]
  champion: Nationality | null; runnerUp: Nationality | null
  stat: StatLine                                        // 내 국제전 성적
}
export type IntlResult = 'champion' | 'runnerUp' | 'semi' | 'group'
export type IntlRecord = { year: number; kind: Tournament; nation: Nationality; result: IntlResult; stat: StatLine }

export const intlTeamId = (nation: Nationality): string => `intl-${nation}`
export const myNation = (world: World): Nationality => world.players[world.me.playerId].nationality
export const intlSideIds = (world: World): string[] => world.intl?.rosters[myNation(world)] ?? []
/** 오늘 내 나라의 경기. 탈락했거나 대회가 끝났으면 undefined */
export const todaysIntlGame = (world: World): IntlGame | undefined =>
  world.intl?.games[world.intl.day]?.find(g => g.home === myNation(world) || g.away === myNation(world))
/** 대회 날짜를 world의 dayIndex에 이어 붙인다(등판 간격 계산용) */
export const intlGameDay = (world: World): number => world.dayIndex + world.intl!.day

/** 4팀 풀리그 3일치: [0-1, 2-3], [0-2, 1-3], [0-3, 1-2] */
const ROUNDS = [[[0, 1], [2, 3]], [[0, 2], [1, 3]], [[0, 3], [1, 2]]]

export function createTournament(world: World, kind: Tournament): IntlState {
  const { rosters, temps } = selectRosters(world, kind)
  const nations = nationsFor(myNation(world))
  const rng = worldRng(world), bag = [...nations]
  const shuffled: Nationality[] = []
  while (bag.length) shuffled.push(bag.splice(Math.floor(rng.next() * bag.length), 1)[0])
  const groups: [Nationality[], Nationality[]] = [shuffled.slice(0, 4), shuffled.slice(4)]
  const games = ROUNDS.map(round => groups.flatMap(g => round.map(([a, b]) => ({ home: g[a], away: g[b] }))))
  // 시즌 끝의 피로·등판 간격이 대회를 막지 않게
  for (const id of Object.values(rosters).flat()) Object.assign(world.status[id], { fatigue: 0, availableFromDay: -99, lastStartDay: -99 })
  world.intlDone = `${world.year}:${kind}`
  return (world.intl = { kind, year: world.year, day: 0, stage: 'invite', nations, groups, rosters, temps, games, champion: null, runnerUp: null, stat: emptyStat() })
}

const winner = (g: IntlGame): Nationality => (g.runs![0] > g.runs![1] ? g.home : g.away)

/** 조 순위: 승 → 득실차 → 추첨 */
function ranking(world: World, group: Nationality[], games: IntlGame[]): Nationality[] {
  const rng = worldRng(world)
  const rows = group.map(n => {
    let w = 0, diff = 0
    for (const g of games) if (g.home === n || g.away === n) { diff += (g.runs![0] - g.runs![1]) * (g.home === n ? 1 : -1); if (winner(g) === n) w++ }
    return { n, w, diff, lot: rng.next() }
  })
  return rows.sort((a, b) => b.w - a.w || b.diff - a.diff || a.lot - b.lot).map(r => r.n)
}

/** 하루치 경기를 모두 치른다. 시즌 기록·순위는 건드리지 않는다. */
export function playIntlDay(world: World, o: { call?: ManagerCall; mySide?: SideSnapshot } = {}): { finished: boolean; myGame: MyGameReport | null } {
  const s = world.intl!
  if (s.champion) return { finished: true, myGame: null }
  const rng = worldRng(world), day = intlGameDay(world), nation = myNation(world), id = world.me.playerId
  const side = (n: Nationality): TeamGameSide => {
    const ids = s.rosters[n]!, teamId = intlTeamId(n)
    if (n !== nation) return buildSideFrom(world, ids, teamId, day)
    const saved = o.mySide?.teamId === teamId ? restoreSide(world, o.mySide, ids) : null
    if (saved) return saved // 아침에 발표한 라인업(감독 결정 포함)
    const built = buildSideFrom(world, ids, teamId, day)
    return o.call ? applyManagerCall(world, built, day, o.call, ids) : built
  }
  const played = new Set<string>()
  let myGame: MyGameReport | null = null
  for (const g of s.games[s.day]) {
    const home = side(g.home), away = side(g.away)
    const unavailable = world.status[id].injury !== null
    const condition: Record<string, number> = {}
    for (const t of [home, away]) for (const p of [...t.lineup.map(x => x.player), ...t.bench, t.startingPitcher, ...t.bullpen]) {
      const st = world.status[p.id]
      condition[p.id] = conditionDelta(rng, st.fatigue, st.adaptDays)
    }
    const result = simulateGame({ home, away, weather: INDOOR, postseason: false, condition, boost: mentalOf(world, id).bigGame ? { id, amount: BIG_GAME_BOOST } : undefined }, rng)
    g.runs = [result.homeRuns, result.awayRuns]
    afterGame(world, result, new Set([home.startingPitcher.id, away.startingPitcher.id]), day, rng)
    for (const x of appeared(result)) played.add(x)
    if (g.home !== nation && g.away !== nation) continue
    const mine = g.home === nation ? home : away, ran = appeared(result).has(id)
    if (result.great.includes(id)) addNews(world, '호수비를 펼쳤습니다')
    if (ran) {
      s.stat.g++
      if (mine.lineup.some(x => x.player.id === id) || mine.startingPitcher.id === id) s.stat.gs++
      if (result.batting[id]) addBatting(s.stat.bat, result.batting[id])
      if (result.pitching[id]) addPitching(s.stat.pitch, result.pitching[id])
    }
    myGame = {
      level: 'MLB', home: intlTeamId(g.home), away: intlTeamId(g.away), homeRuns: result.homeRuns, awayRuns: result.awayRuns, innings: result.innings, weather: INDOOR,
      postponed: false, played: ran, bat: result.batting[id] ?? null, pitch: result.pitching[id] ?? null, ...mySpot(world, mine, result, unavailable),
    }
  }
  // 하루가 지난다: 대표 선수만 피로가 풀리고 부상 일수가 준다(다른 선수는 비시즌이라 그대로)
  if (endOfDay(world, played, Object.values(s.rosters).flat()).myRecovered) onRecovery(world)
  s.day++
  if (s.day === ROUNDS.length) {
    const [a, b] = s.groups.map(g => ranking(world, g, s.games.flat().filter(x => g.includes(x.home))))
    s.games.push([{ home: a[0], away: b[1] }, { home: b[0], away: a[1] }])
  } else if (s.day === ROUNDS.length + 1) {
    const [x, y] = s.games[s.day - 1].map(winner)
    s.games.push([{ home: x, away: y }])
  } else if (s.day === ROUNDS.length + 2) {
    const final = s.games[s.day - 1][0]
    s.champion = winner(final)
    s.runnerUp = s.champion === final.home ? final.away : final.home
  }
  return { finished: s.champion !== null, myGame }
}

export function intlResult(s: IntlState, nation: Nationality): IntlResult {
  if (s.champion === nation) return 'champion'
  if (s.runnerUp === nation) return 'runnerUp'
  return s.games[ROUNDS.length]?.some(g => g.home === nation || g.away === nation) ? 'semi' : 'group'
}

/** 참가했으면 기록을 남기고, 임시 선수를 지우고, 대회 상태를 없앤다. */
export function endTournament(world: World): void {
  const s = world.intl
  if (!s) return
  const id = world.me.playerId, nation = myNation(world)
  if (s.stage === 'play' && intlSideIds(world).includes(id))
    (world.me.intl ??= []).push({ year: s.year, kind: s.kind, nation, result: intlResult(s, nation), stat: s.stat })
  // 대회의 피로와 등판 간격은 남기지 않는다(WBC 참가 피로는 startNextSeason이 따로 넣는다)
  for (const x of Object.values(s.rosters).flat()) Object.assign(world.status[x], { fatigue: 0, availableFromDay: -99, lastStartDay: -99 })
  // 11월 부상은 시즌까지 남은 기간만큼 나아 있다(뽑을 때 부상자는 뺐으니 모두 대회에서 생긴 것)
  if (s.kind === 'premier12') for (const x of Object.values(s.rosters).flat()) {
    const st = world.status[x]
    if (!st.injury) continue
    st.injury.daysLeft -= INTL.premierHeal
    if (st.injury.daysLeft <= 0) { st.injury = null; if (x === id) onRecovery(world) }
  }
  for (const x of s.temps) { delete world.players[x]; delete world.status[x] }
  delete world.intl
}
