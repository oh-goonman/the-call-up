import { LEVELS, TEAMS } from '../data/teams'
import { FALL_PARKS } from '../data/event-parks'
import { fallTeamId, LEAGUES, leagueKey, type LeagueKey, type WinterLeague } from './fall-leagues'
import { adjustTrust, remember } from '../npc/state'
import { type MyGameReport } from './day'
import type { CareerEvent } from './events'
import { type ManagerCall, type SideSnapshot } from './lineup'
import { onRecovery } from './medical'
import { overall } from './overall'
import { minorPerformance } from './perf'
import { AFL, GAME_SKILL_CAP, GAME_SKILL_GAIN, INTL, RULE5_YEARS_OLD, SERVICE_DAYS_PER_YEAR, WINTER } from './rules'
import { selectWinter, winterTerms, type WinterTerms } from './winter'
import { addPopularity } from './style'
import { gainPosSkill } from './training'
import { aflRoster, winterRoster } from './club-news'
import { addNews, clubKey, emptyStat, offForty, worldRng, type StatLine, type World } from './world'
import { playTournamentDay } from './tournament-day'

const OUT_PITCHES = 5 // 아웃 하나에 드는 투구 수(이닝당 15개 안팎)

/** LEAGUES.afl.teams 순서대로 선수를 보내는 MLB 구단(2026년 발표 기준) */
const AFL_ORGS: readonly (readonly string[])[] = [
  ['ATL', 'LAD', 'MIA', 'PIT', 'CWS'], ['LAA', 'ATH', 'TOR', 'CHC', 'BOS'], ['STL', 'SEA', 'BAL', 'SD', 'CIN'],
  ['ARI', 'WSH', 'COL', 'MIN', 'NYY'], ['HOU', 'MIL', 'SF', 'TB', 'DET'], ['CLE', 'NYM', 'PHI', 'TEX', 'KC'],
]

export type AflGame = { home: number; away: number; runs?: [home: number, away: number] }
export type AflState = {
  year: number; day: number                  // day: 0부터
  stage: 'invite' | 'play'
  orgs: string[][]; rosters: string[][]      // [AFL 팀] → MLB 구단 5곳, 선수
  mine: number                               // 내 AFL 팀
  games: AflGame[][]                         // games[day]
  champion: number | null
  stat: StatLine                             // 내 AFL 성적
  league?: WinterLeague                      // 없으면 AFL
  terms?: WinterTerms                        // 윈터리그에서 구단이 내 선수에게 붙인 조건
  told?: string[]                            // 일정에 이미 올린 감독 알림
}
export type AflRecord = { year: number; team: number; champion: boolean; star: boolean; stat: StatLine; league?: WinterLeague }

/** 리그 첫날부터 일요일을 쉰다(6일마다 하루 건너뛴다). */
export function aflDate(day: number, key: LeagueKey = 'afl'): string {
  const [month, first] = LEAGUES[key].start
  const d = new Date(Date.UTC(2000, month - 1, first + day + Math.floor(day / 6)))
  return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일`
}

/** 구단별로 보낼 유망주: 싱글A~트리플A의 서비스 1년 미만 어린 선수. 능력치와 올해 성적 순이되 덜 뛴 선수와 곧 룰5 대상인 선수를 얹어 준다. */
export function selectAfl(world: World): Record<string, string[]> {
  const score = (id: string) => overall(world.players[id]) + minorPerformance(world, id).score
    + (minorPerformance(world, id).games < AFL.fewGames ? AFL.fewBonus : 0)
    + (offForty(world, id) && world.status[id].proSeasons >= RULE5_YEARS_OLD - 1 ? AFL.rule5Bonus : 0)
  const out: Record<string, string[]> = {}
  for (const t of TEAMS) {
    const ids = LEVELS.filter(l => l !== 'ROK' && l !== 'MLB').flatMap(l => world.clubs[clubKey(t.id, l)]).filter(id => {
      const st = world.status[id]
      return world.players[id].age <= AFL.maxAge && st.mlbDays < SERVICE_DAYS_PER_YEAR && !st.injury && !st.il
    })
    const value = new Map(ids.map(id => [id, score(id)]))
    ids.sort((a, b) => value.get(b)! - value.get(a)! || (a < b ? -1 : 1))
    const pitcher = (id: string) => world.players[id].position === 'P'
    out[t.id] = [...ids.filter(pitcher).slice(0, AFL.pitchers), ...ids.filter(id => !pitcher(id)).slice(0, AFL.hitters)]
  }
  return out
}

/** 풀리그를 정규 경기 수만큼 돈다. 두 번째 바퀴마다 홈·원정을 바꾼다. */
function schedule(teams: number): AflGame[][] {
  const lap = teams - 1
  return Array.from({ length: AFL.games }, (_, day) => {
    const r = day % lap, ring = Array.from({ length: lap }, (_, i) => i + 1)
    const turn = [0, ...ring.slice(r), ...ring.slice(0, r)]
    return Array.from({ length: teams / 2 }, (_, i) => {
      const a = turn[i], b = turn[lap - i]
      return Math.floor(day / lap) % 2 ? { home: b, away: a } : { home: a, away: b }
    })
  })
}

/** 내가 뽑힌 해에 만든다. */
export function createAfl(world: World, picks = selectAfl(world)): AflState {
  const orgs = AFL_ORGS.map(o => [...o])
  const rosters = orgs.map(o => o.flatMap(t => picks[t]))
  for (const id of rosters.flat()) Object.assign(world.status[id], { fatigue: 0, availableFromDay: -99, lastStartDay: -99, lastPitchDay: -99 })
  world.aflDone = world.year
  aflRoster(world, picks[world.me.teamId] ?? [])
  return (world.afl = { year: world.year, day: 0, stage: 'invite', orgs, rosters, mine: rosters.findIndex(r => r.includes(world.me.playerId)), games: schedule(rosters.length), champion: null, stat: emptyStat() })
}

/** 내가 초청받은 해에 만드는 윈터리그 */
export function createWinter(world: World, league: WinterLeague): AflState {
  const { rosters, mine } = selectWinter(world, league)
  for (const id of rosters.flat()) Object.assign(world.status[id], { fatigue: 0, availableFromDay: -99, lastStartDay: -99, lastPitchDay: -99 })
  return (world.afl = { league, terms: winterTerms(world), year: world.year, day: 0, stage: 'invite', orgs: rosters.map(() => []), rosters, mine, games: schedule(rosters.length), champion: null, stat: emptyStat() })
}

/** AFL 일정의 날짜를 world의 dayIndex에 이어 붙인다(등판 간격 계산용) */
export const aflGameDay = (world: World): number => world.dayIndex + world.afl!.day
export const todaysAflGame = (world: World): AflGame | undefined =>
  world.afl?.games[world.afl.day]?.find(g => g.home === world.afl!.mine || g.away === world.afl!.mine)

const winner = (g: AflGame): number => (g.runs![0] > g.runs![1] ? g.home : g.away)

/** 정규 일정 순위: 승 → 득실차 → 팀 번호 */
export function aflStandings(s: AflState): { team: number; w: number; l: number; diff: number }[] {
  const rows = s.rosters.map((_, team) => ({ team, w: 0, l: 0, diff: 0 }))
  for (const g of s.games.slice(0, AFL.games).flat()) if (g.runs) {
    const d = g.runs[0] - g.runs[1]
    for (const [team, diff] of [[g.home, d], [g.away, -d]]) { rows[team].diff += diff; if (diff > 0) rows[team].w++; else rows[team].l++ }
  }
  return rows.sort((a, b) => b.w - a.w || b.diff - a.diff || a.team - b.team)
}

/** 우승이 정해졌거나 내 팀이 토너먼트에서 떨어졌는가 */
export function aflOver(world: World): boolean {
  const s = world.afl!, post = s.games.slice(AFL.games)
  const missed = !!s.league && s.day >= AFL.games && !!post.length && !post[0].some(g => g.home === s.mine || g.away === s.mine)
  return s.champion !== null || missed || post.flat().some(g => g.runs && (g.home === s.mine || g.away === s.mine) && winner(g) !== s.mine)
}

const goodStat = (world: World, stat: StatLine): boolean => world.players[world.me.playerId].position === 'P'
  ? stat.pitch.outs >= AFL.starOuts && stat.pitch.r * 27 / stat.pitch.outs <= AFL.starRa9
  : stat.bat.ab >= AFL.starAb && (stat.bat.h / stat.bat.ab >= AFL.starAvg || stat.bat.hr >= AFL.starHr)

/** 하루치 경기를 모두 치른다. 시즌 기록·순위는 건드리지 않는다. */
export function playAflDay(world: World, o: { call?: ManagerCall; mySide?: SideSnapshot } = {}): { finished: boolean; myGame: MyGameReport | null } {
  const s = world.afl!
  if (s.champion !== null) return { finished: true, myGame: null }
  const rng = worldRng(world), day = aflGameDay(world)
  const id = world.me.playerId, limit = s.terms && 'role' in s.terms ? s.terms : undefined
  const myGame = playTournamentDay(world, rng, {
    games: s.games[s.day], mine: s.mine, day, stat: s.stat, allIds: s.rosters.flat(), rosters: i => s.rosters[i], teamId: i => fallTeamId(leagueKey(s), i), date: aflDate(s.day, leagueKey(s)), call: o.call, mySide: o.mySide,
    ...(limit && { pitchCap: { [id]: Math.min(limit.pitches, Math.max(1, limit.outs - s.stat.pitch.outs) * OUT_PITCHES) } }), // 남은 이닝이 적으면 투구 수도 줄인다
    onMyGame: (spot, ran) => { if (ran) grow(world, spot.pos, !!s.league) },
    venue: g => FALL_PARKS[leagueKey(s)][g.home], // 홈 팀의 구장
  })
  // 조건의 등판 간격은 투구 수에 따른 휴식보다 길 때만 늘린다
  const me = world.status[id]
  if (limit && me.lastPitchDay === day) me.availableFromDay = Math.max(me.availableFromDay, day + limit.gap)
  s.day++
  const seed = () => aflStandings(s).map(r => r.team)
  const star = () => {
    if (!goodStat(world, s.stat)) return
    addPopularity(world, AFL.popStar)
    const [text, bio] = s.league ? [`${LEAGUES[s.league].name} 올스타에 뽑혔습니다`, `${LEAGUES[s.league].name} 올스타 선정`] : ['AFL 올스타 경기(Fall Stars)에 뽑혔습니다', 'AFL 올스타 선정']
    addNews(world, text, undefined, true, { bio })
  }
  if (s.league) { // 윈터리그: 상위 4팀의 4강과 결승
    if (s.day === AFL.games) {
      const [a, b, c, d] = seed()
      s.games.push([{ home: a, away: d }, { home: b, away: c }])
      star()
    } else if (s.day === AFL.games + 1) {
      const [x, y] = s.games[s.day - 1].map(winner)
      s.games.push([{ home: x, away: y }])
    } else if (s.day === AFL.games + 2) s.champion = winner(s.games[s.day - 1][0])
  } else if (s.day === AFL.games) {
    const [, , c, d, e, f] = seed()
    s.games.push([{ home: c, away: f }, { home: d, away: e }])
    star()
  } else if (s.day === AFL.games + 1) {
    const [a, b] = seed(), [low, high] = s.games[s.day - 1].map(winner) // 1번은 4·5번 승자, 2번은 3·6번 승자
    s.games.push([{ home: a, away: high }, { home: b, away: low }])
  } else if (s.day === AFL.games + 2) {
    const [x, y] = s.games[s.day - 1].map(winner)
    s.games.push([{ home: x, away: y }])
  } else if (s.day === AFL.games + 3) s.champion = winner(s.games[s.day - 1][0])
  return { finished: s.champion !== null, myGame }
}

/** 뛴 경기는 훈련 경험치와 선 자리의 수비 숙련도를 남긴다. */
function grow(world: World, pos: MyGameReport['pos'], winter: boolean): void {
  const id = world.me.playerId, p = world.players[id], st = world.status[id]
  const keys = p.position === 'P' ? ['velocity', 'stuff', 'movement', 'control', 'command'] as const : ['contact', 'power', 'eye', 'fielding'] as const
  for (const k of keys) if (k !== 'fielding' || !(winter && pos === 'DH')) st.exp[k] = (st.exp[k] ?? 0) + AFL.exp
  if (pos && pos !== 'DH' && (p.posSkill?.[pos] ?? GAME_SKILL_CAP) < GAME_SKILL_CAP) gainPosSkill(world, pos, GAME_SKILL_GAIN)
}

/** 피로·등판 간격을 지우고 AFL 상태를 없앤다. 11월 부상은 시즌까지 남은 기간만큼 나아 있다. */
function close(world: World): void {
  for (const id of world.afl!.rosters.flat()) {
    const st = world.status[id]
    Object.assign(st, { fatigue: 0, availableFromDay: -99, lastStartDay: -99, lastPitchDay: -99 })
    if (world.afl!.stage !== 'play' || !st.injury) continue
    st.injury.daysLeft -= INTL.premierHeal
    if (st.injury.daysLeft <= 0) { st.injury = null; if (id === world.me.playerId) onRecovery(world) }
  }
  delete world.afl
}

const tell = (world: World, text: string, turning?: boolean, kind?: 'mine' | 'office', bio?: string): CareerEvent => { addNews(world, text, kind, turning,
  bio === undefined ? undefined : { bio }); return { kind: 'news', text } }

/** 참가 여부를 답한다. 거절하면 프런트의 신뢰가 조금 내려간다. */
export function respondAfl(world: World, join: boolean): CareerEvent[] {
  const s = world.afl
  if (!s || s.stage !== 'invite') return []
  const league = LEAGUES[leagueKey(s)], team = league.teams[s.mine]
  if (join && s.league) { // 구단 기사는 참가를 정한 뒤에 쓴다
    const org = new Set((['MLB', 'AAA'] as const).flatMap(l => world.clubs[clubKey(world.me.teamId, l)]))
    winterRoster(world, s.rosters.flat().filter(id => id === world.me.playerId || org.has(id)), league.name)
  }
  if (join) { s.stage = 'play'; world.eventWeek = `${world.year}:${world.offseasonWeek}`; return [tell(world, `${team}에서 ${league.name}에 참가합니다`, true, undefined, `${s.year} ${league.name} 참가 (${team})`)] }
  // 윈터리그는 구단이 보내는 것이 아니라 거절해도 벌점이 없다
  if (!s.league) { adjustTrust(world, 'front', AFL.declineTrust); remember(world, 'front', '애리조나 가을 리그 참가를 거절함') }
  close(world)
  return [tell(world, `${league.name} 참가를 거절했습니다`)]
}

/** 남은 경기를 모두 치르고 기록·인기도·다음 시즌 피로를 남긴다. */
export function concludeAfl(world: World): CareerEvent[] {
  const s = world.afl
  if (!s) return []
  while (!playAflDay(world).finished);
  const champion = s.champion === s.mine, league = LEAGUES[leagueKey(s)], short = s.league ? league.name : 'AFL'
  const rec: AflRecord = { year: s.year, team: s.mine, champion, star: goodStat(world, s.stat), stat: s.stat, ...(s.league && { league: s.league }) }
  ;(world.me.afl ??= []).push(rec)
  if (champion) addPopularity(world, AFL.popChampion)
  if (s.league) {
    world.winterTired = true
    const health = (world.me.health ??= {}) // 해가 바뀌면 날짜가 0부터라 다음 시즌의 날짜로 적는다
    health.risk = [...(health.risk ?? []), { mult: WINTER.risk.mult, until: (world.year + 1) * 1000 + WINTER.risk.days }]
  } else world.aflTired = true
  close(world)
  addNews(world, `${short} 우승: ${league.teams[s.champion!]}`, 'office') // 리그 소식은 MLB 탭에도
  return [tell(world, champion ? `${short} 우승!` : `${short} 일정이 끝났습니다`, champion, champion ? undefined : 'mine', champion ? `${s.year} ${short} 우승` : '')]
}

/** 올해 AFL 성적이 좋았으면 캠프 초청과 40인 보호에서 얹어 주는 점수 */
export const aflBonus = (world: World): number => (world.me.afl?.some(r => r.year === world.year && r.star) ? AFL.campBonus : 0)
