import type { Nationality } from '../../data/teams'
import { type MyGameReport } from '../day'
import { type ManagerCall, type SideSnapshot } from '../lineup'
import { onRecovery } from '../medical'
import { INTL } from '../rules'
import { BIG_GAME_BOOST, mentalOf } from '../style'
import { emptyStat, worldRng, type StatLine, type World } from '../world'
import { nationsFor, selectRosters, type Tournament } from './roster'
import { playTournamentDay } from '../tournament-day'

export type IntlGame = { home: Nationality; away: Nationality; runs?: [home: number, away: number] }
export type IntlState = {
  kind: Tournament; year: number; day: number           // day: 0부터
  stage: 'invite' | 'play'; nations: Nationality[]; groups: Nationality[][]
  rosters: Partial<Record<Nationality, string[]>>; temps: string[]
  games: IntlGame[][]                                   // games[day]
  champion: Nationality | null; runnerUp: Nationality | null
  stat: StatLine                                        // 내 국제전 성적
}
export type IntlResult = 'champion' | 'runnerUp' | 'semi' | 'quarter' | 'group'
export type IntlRecord = { year: number; kind: Tournament; nation: Nationality; result: IntlResult; stat: StatLine }

export const intlTeamId = (nation: Nationality): string => `intl-${nation}`
export const myNation = (world: World): Nationality => world.players[world.me.playerId].nationality
export const intlSideIds = (world: World): string[] => world.intl?.rosters[myNation(world)] ?? []
/** 오늘 내 나라의 경기. 탈락했거나 대회가 끝났으면 undefined */
export const todaysIntlGame = (world: World): IntlGame | undefined =>
  world.intl?.games[world.intl.day]?.find(g => g.home === myNation(world) || g.away === myNation(world))
/** 대회 날짜를 world의 dayIndex에 이어 붙인다(등판 간격 계산용) */
export const intlGameDay = (world: World): number => world.dayIndex + world.intl!.day

/** 풀리그 대진(원형 방식). 팀 수가 홀수면 하루에 한 팀씩 쉰다 */
function roundRobin<T>(group: T[]): [T, T][][] {
  const seats: (T | null)[] = group.length % 2 ? [...group, null] : [...group], n = seats.length
  return Array.from({ length: n - 1 }, () => {
    const day = Array.from({ length: n / 2 }, (_, i) => [seats[i], seats[n - 1 - i]]).filter((g): g is [T, T] => g[0] !== null && g[1] !== null)
    seats.splice(1, 0, seats.pop()!)
    return day
  })
}

/** 조별 리그가 며칠인지 */
export const poolDays = (s: IntlState): number => s.groups[0].length - 1 + (s.groups[0].length % 2)

export function createTournament(world: World, kind: Tournament): IntlState {
  const { rosters, temps } = selectRosters(world, kind)
  const nations = nationsFor(myNation(world), kind)
  const rng = worldRng(world), bag = [...nations]
  const shuffled: Nationality[] = []
  while (bag.length) shuffled.push(bag.splice(Math.floor(rng.next() * bag.length), 1)[0])
  const count = INTL.groups[kind], size = nations.length / count
  const groups = Array.from({ length: count }, (_, i) => shuffled.slice(i * size, (i + 1) * size))
  const rounds = groups.map(roundRobin)
  const games = rounds[0].map((_, day) => rounds.flatMap(r => r[day].map(([home, away]) => ({ home, away }))))
  // 시즌 끝의 피로·등판 간격이 대회를 막지 않게
  for (const id of Object.values(rosters).flat()) Object.assign(world.status[id], { fatigue: 0, availableFromDay: -99, lastStartDay: -99, lastPitchDay: -99 })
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
  const myGame = playTournamentDay(world, rng, {
    games: s.games[s.day], mine: nation, day, stat: s.stat, allIds: Object.values(s.rosters).flat(), rosters: n => s.rosters[n]!, teamId: intlTeamId, call: o.call, mySide: o.mySide,
    boost: mentalOf(world, id).bigGame ? BIG_GAME_BOOST : 0, greatNews: true,
  })
  s.day++
  const pool = poolDays(s), last = s.games[s.day - 1]
  if (s.day === pool) {
    // 조 1위는 옆 조 2위와 만난다(A-B, C-D). 같은 조끼리는 결승에서나 다시 만난다
    const top = s.groups.map(g => ranking(world, g, s.games.flat().filter(x => g.includes(x.home))))
    const pairs: IntlGame[] = []
    for (let i = 0; i < top.length; i += 2) pairs.push({ home: top[i][0], away: top[i + 1][1] }, { home: top[i + 1][0], away: top[i][1] })
    s.games.push(pairs)
  } else if (s.day > pool && last.length > 1) {
    const won = last.map(winner), half = won.length / 2
    s.games.push(Array.from({ length: half }, (_, i) => ({ home: won[i], away: won[i + half] })))
  } else if (s.day > pool) {
    s.champion = winner(last[0])
    s.runnerUp = s.champion === last[0].home ? last[0].away : last[0].home
  }
  return { finished: s.champion !== null, myGame }
}

export function intlResult(s: IntlState, nation: Nationality): IntlResult {
  if (s.champion === nation) return 'champion'
  if (s.runnerUp === nation) return 'runnerUp'
  const out = s.games.slice(poolDays(s)).filter(day => day.some(g => g.home === nation || g.away === nation))
  return !out.length ? 'group' : out.at(-1)!.length === 4 ? 'quarter' : 'semi'
}

/** 참가했으면 기록을 남기고, 임시 선수를 지우고, 대회 상태를 없앤다. */
export function endTournament(world: World): void {
  const s = world.intl
  if (!s) return
  const id = world.me.playerId, nation = myNation(world)
  if (s.stage === 'play' && intlSideIds(world).includes(id))
    (world.me.intl ??= []).push({ year: s.year, kind: s.kind, nation, result: intlResult(s, nation), stat: s.stat })
  // 대회의 피로와 등판 간격은 남기지 않는다(WBC 참가 피로는 startNextSeason이 따로 넣는다)
  for (const x of Object.values(s.rosters).flat()) Object.assign(world.status[x], { fatigue: 0, availableFromDay: -99, lastStartDay: -99, lastPitchDay: -99 })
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
