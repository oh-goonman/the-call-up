import { nationalPlayer } from '../club-news'
import { ownerMap } from '../news'
import type { Nationality } from '../../data/teams'
import { finalPark, hostsOf, poolPark, type EventPark, type Host } from '../../data/event-parks'
import { type MyGameReport } from '../day'
import { type ManagerCall, type SideSnapshot } from '../lineup'
import { onRecovery } from '../medical'
import { INTL } from '../rules'
import { BIG_GAME_BOOST, mentalOf } from '../style'
import { emptyStat, worldRng, type StatLine, type World } from '../world'
import { nationsFor, selectRosters, TOURNAMENT_KO, type Tournament } from './roster'
import { playTournamentDay } from '../tournament-day'

export type IntlGame = { home: Nationality; away: Nationality; runs?: [home: number, away: number] }
export type IntlState = {
  kind: Tournament; year: number; day: number           // day: 0부터
  stage: 'invite' | 'play'; nations: Nationality[]; groups: Nationality[][]
  rosters: Partial<Record<Nationality, string[]>>; temps: string[]
  games: IntlGame[][]                                   // games[day]
  champion: Nationality | null; runnerUp: Nationality | null
  second?: Nationality[][]; super?: Nationality[]        // 프리미어12의 2라운드 조와 슈퍼라운드 팀
  hosts?: Host[]                                         // 개최국 세 곳(인프라 큰 순). 예전 저장에는 없어 시드로 다시 정한다
  stat: StatLine                                        // 내 국제전 성적
  told?: string[]                                       // 일정에 이미 올린 감독 알림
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

/** 대회 날짜: 프리미어12는 11월 10일, WBC는 3월 8일부터 */
export function intlDate(kind: Tournament, day: number): string {
  const [month, first] = kind === 'premier12' ? [11, 10] : [3, 8]
  return `${month}월 ${first + day}일`
}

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
/** 16개국 프리미어12: 조별 리그 → 2라운드 두 조 → 슈퍼라운드(풀리그) → 결승. 12개국이던 저장은 조가 둘이라 예전 방식 */
export const twoStage = (s: IntlState): boolean => s.kind === 'premier12' && s.groups.length === 4

/** 조별 풀리그의 날짜별 대진 */
function groupDays(groups: Nationality[][]): IntlGame[][] {
  const rounds = groups.map(roundRobin)
  return rounds[0].map((_, day) => rounds.flatMap(r => r[day].map(([home, away]) => ({ home, away }))))
}

export function createTournament(world: World, kind: Tournament): IntlState {
  const { rosters, temps } = selectRosters(world, kind)
  const nations = nationsFor(myNation(world), kind)
  const rng = worldRng(world), bag = [...nations]
  const shuffled: Nationality[] = []
  while (bag.length) shuffled.push(bag.splice(Math.floor(rng.next() * bag.length), 1)[0])
  const count = INTL.groups[kind], size = nations.length / count
  const groups = Array.from({ length: count }, (_, i) => shuffled.slice(i * size, (i + 1) * size))
  const games = groupDays(groups)
  // 시즌 끝의 피로·등판 간격이 대회를 막지 않게
  for (const id of Object.values(rosters).flat()) Object.assign(world.status[id], { fatigue: 0, availableFromDay: -99, lastStartDay: -99, lastPitchDay: -99 })
  world.intlDone = `${world.year}:${kind}`
  const owner = ownerMap(world)
  for (const id of Object.values(rosters).flat()) if (owner.get(id) === world.me.teamId) nationalPlayer(world, id, TOURNAMENT_KO[kind])
  return (world.intl = { kind, year: world.year, day: 0, stage: 'invite', nations, groups, rosters, temps, games, champion: null, runnerUp: null, stat: emptyStat(), hosts: hostsOf(world.seed, kind, world.year) })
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

/** 그 대회의 개최국 세 곳 */
export const intlHosts = (world: World, s: IntlState): Host[] => s.hosts ?? hostsOf(world.seed, s.kind, s.year)

/** 그날 경기의 구장: 조별 리그는 개최국에 나눈 그 조의 구장, 그 뒤(2라운드·슈퍼라운드·토너먼트)는 개최국 가운데 인프라가 가장 큰 나라의 결선 구장 */
export function intlVenue(world: World, s: IntlState, home: Nationality): EventPark {
  const hosts = intlHosts(world, s), i = s.groups.findIndex(gr => gr.includes(home))
  return s.day < poolDays(s) && i >= 0 ? poolPark(hosts, i) : finalPark(hosts)
}

/** 하루치 경기를 모두 치른다. 시즌 기록·순위는 건드리지 않는다. */
export function playIntlDay(world: World, o: { call?: ManagerCall; mySide?: SideSnapshot } = {}): { finished: boolean; myGame: MyGameReport | null } {
  const s = world.intl!
  if (s.champion) return { finished: true, myGame: null }
  const rng = worldRng(world), day = intlGameDay(world), nation = myNation(world), id = world.me.playerId
  const myGame = playTournamentDay(world, rng, {
    games: s.games[s.day], mine: nation, day, stat: s.stat, allIds: Object.values(s.rosters).flat(), rosters: n => s.rosters[n]!, teamId: intlTeamId, date: intlDate(s.kind, s.day), call: o.call, mySide: o.mySide,
    boost: mentalOf(world, id).bigGame ? BIG_GAME_BOOST : 0, greatNews: true,
    ...(s.kind === 'wbc' && { rules: wbcRules(s) }),
    abs: false,   // 2026 WBC는 ABS 챌린지를 쓰지 않았다(프리미어12도 같이 둔다)
    // 조별 리그는 그 조의 구장, 그 뒤(2라운드·슈퍼라운드·토너먼트)는 결선 구장
    venue: g => intlVenue(world, s, g.home),
  })
  s.day++
  const pool = poolDays(s), last = s.games[s.day - 1]
  const final = (a: Nationality, b: Nationality) => s.games.push([{ home: a, away: b }])
  const crown = () => {
    s.champion = winner(last[0])
    s.runnerUp = s.champion === last[0].home ? last[0].away : last[0].home
  }
  // 그 단계(pool일)의 경기만으로 조 순위를 낸다
  const stage = (groups: Nationality[][]) => groups.map(g => ranking(world, g, s.games.slice(s.day - pool, s.day).flat().filter(x => g.includes(x.home) && g.includes(x.away))))
  if (twoStage(s)) {
    if (s.day === pool) {
      const [a, b, c, d] = stage(s.groups)
      s.second = [[a[0], b[1], c[0], d[1]], [b[0], a[1], d[0], c[1]]]
      s.games.push(...groupDays(s.second))
    } else if (s.day === pool * 2) {
      const [e, f] = stage(s.second!)
      s.super = [e[0], f[0], e[1], f[1]]
      s.games.push(...groupDays([s.super]))
    } else if (s.day === pool * 3) {
      const [top] = stage([s.super!])
      final(top[0], top[1])
    } else if (s.day > pool * 3) crown()
  } else if (s.day === pool) {
    // 조 1위는 옆 조 2위와 만난다(A-B, C-D). 같은 조끼리는 결승에서나 다시 만난다
    const top = s.groups.map(g => ranking(world, g, s.games.flat().filter(x => g.includes(x.home))))
    const pairs: IntlGame[] = []
    for (let i = 0; i < top.length; i += 2) pairs.push({ home: top[i][0], away: top[i + 1][1] }, { home: top[i + 1][0], away: top[i][1] })
    s.games.push(pairs)
  } else if (s.day > pool && last.length > 1) {
    const won = last.map(winner), half = won.length / 2
    s.games.push(Array.from({ length: half }, (_, i) => ({ home: won[i], away: won[i + half] })))
  } else if (s.day > pool) crown()
  return { finished: s.champion !== null, myGame }
}

/** WBC의 그날 규칙: 조별 65구, 8강 80구, 그 뒤 95구. 콜드게임은 8강까지 */
function wbcRules(s: IntlState): { pitchMax: number; mercy: boolean } {
  const max = INTL.wbcPitchMax, pool = poolDays(s)
  return s.day < pool ? { pitchMax: max.pool, mercy: true } : s.day === pool ? { pitchMax: max.quarter, mercy: true } : { pitchMax: max.final, mercy: false }
}

export function intlResult(s: IntlState, nation: Nationality): IntlResult {
  if (s.champion === nation) return 'champion'
  if (s.runnerUp === nation) return 'runnerUp'
  if (twoStage(s)) return s.super?.includes(nation) ? 'semi' : s.second?.flat().includes(nation) ? 'quarter' : 'group'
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
