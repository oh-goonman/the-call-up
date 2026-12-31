import { aflDate, aflStandings, type AflGame } from '../career/afl'
import { LEAGUES, leagueKey } from '../career/fall-leagues'
import { eventSide, inEvent } from '../career/event-day'
import { myNation, type IntlGame, poolDays, twoStage, type IntlState } from '../career/intl/tournament'
import { TOURNAMENT_KO } from '../career/intl/offseason'
import { AFL } from '../career/rules'
import { rosterLines, type RosterLine } from '../career/roster-lines'
import { type World } from '../career/world'
import { type Nationality } from '../data/teams'
import type { Ctx } from './app'
import type { CalDay } from './calendar'
import { h, table } from './dom'
import { aflEmblem, nationEmblem } from './emblem'
import { NATIONALITY_KO } from '../data/teams'
import { intlHeader, nationalTeamName } from './format'

/** 대회 날짜별 이름: 조별 리그 뒤에 (네 조면 8강,) 4강, 결승. 16개국 프리미어12는 2라운드, 슈퍼라운드, 결승 */
const roundNames = (s: IntlState): string[] => {
  const days = (name: string) => Array<string>(poolDays(s)).fill(name)
  return [...days('조별 리그'), ...(twoStage(s) ? [...days('2라운드'), ...days('슈퍼라운드')] : [...(s.groups.length === 4 ? ['8강'] : []), '4강']), '결승']
}

/** 대표팀·AFL 선수단 표. 내 선수는 ★를 달고 맨 위에 두며, 상태 열은 부상자가 있을 때만 */
export function rosterTable(rows: RosterLine[]): HTMLElement {
  const hurt = rows.some(r => r.status)
  return table(['이름', '포지션', '나이', '종합', '소속', ...(hurt ? ['상태'] : [])],
    [...rows].sort((a, b) => Number(b.me) - Number(a.me)).map(r => [r.me ? `★ ${r.name}` : r.name, r.position, r.age, r.ovr, r.team, ...(hurt ? [r.status] : [])]))
}

export const intlRosterRows = (world: World): RosterLine[] => rosterLines(world, eventSide(world).ids)

type ScheduleLine = { date: string; round: string; opponent: string | null; nation?: Nationality; home: boolean; result: string; today: boolean }

/** 내 팀의 홈 여부와 결과 */
function mine<T>(g: { home: T; away: T; runs?: [number, number] } | undefined, me: T): { home: boolean; result: string } {
  const home = g?.home === me
  if (!g?.runs) return { home, result: '' }
  const [a, b] = home ? g.runs : [g.runs[1], g.runs[0]]
  return { home, result: `${a > b ? '승' : '패'} ${a}:${b}` }
}

export function intlScheduleRows(world: World): ScheduleLine[] {
  const afl = world.afl
  const key = afl && leagueKey(afl), league = key && LEAGUES[key]
  if (afl) return Array.from({ length: AFL.games + league!.rounds.length }, (_, day) => {
    const games = afl.games[day], g = games?.find(x => x.home === afl.mine || x.away === afl.mine)
    const r = mine(g, afl.mine), playoff = day >= AFL.games
    return {
      date: aflDate(day, key), round: playoff ? league!.rounds[day - AFL.games] : `${day + 1}차전`, home: r.home,
      opponent: g ? league!.teams[r.home ? g.away : g.home] : null,
      // 대진이 나왔는데 내 팀이 없으면 1라운드 부전승이거나 탈락
      result: r.result || (!g && games ? (day === AFL.games && key === 'afl' ? '부전승' : '진출 실패') : ''),
      today: day === afl.day,
    }
  })
  const s = world.intl!, nation = myNation(world)
  return roundNames(s).map((round, day) => {
    const games = s.games[day], g = games?.find(x => x.home === nation || x.away === nation)
    const r = mine(g, nation), other = g ? (r.home ? g.away : g.home) : undefined
    return {
      date: intlHeader(world, day)!.split(' · ')[0], round, home: r.home,
      opponent: other ? NATIONALITY_KO[other] : null, nation: other,
      // 대진이 나왔는데 내 나라가 없으면 탈락
      result: r.result || (!g && games ? (day < poolDays(s) ? '휴식' : '진출 실패') : ''),
      today: day === s.day,
    }
  })
}

export const aflTable = (world: World) => aflStandings(world.afl!).map(r => ({ ...r, name: LEAGUES[leagueKey(world.afl!)].teams[r.team] }))

export function intlGroups(world: World, groups = world.intl!.groups, stage = 0): { nation: Nationality; w: number; l: number; diff: number }[][] {
  const s = world.intl!, days = poolDays(s), games = s.games.slice(stage * days, (stage + 1) * days).flat().filter(g => g.runs)
  return groups.map(group => group.map(nation => {
    const row = { nation, w: 0, l: 0, diff: 0 }
    for (const g of games) if ((g.home === nation || g.away === nation) && group.includes(g.home) && group.includes(g.away)) {
      const d = (g.runs![0] - g.runs![1]) * (g.home === nation ? 1 : -1)
      row.diff += d; if (d > 0) row.w++; else row.l++
    }
    return row
  }).sort((a, b) => b.w - a.w || b.diff - a.diff))
}

const nationLabel = (n: Nationality) => h('span', {}, nationEmblem(n), NATIONALITY_KO[n])
const aflLabel = (world: World, team: number) => h('span', {}, aflEmblem(team, leagueKey(world.afl!)), LEAGUES[leagueKey(world.afl!)].teams[team])

/** 대회 중에는 대표팀(AFL) 화면이 먼저다. clubView면 소속팀 쪽 탭을 보고 있다 */
export const showEvent = (ctx: Ctx): boolean => inEvent(ctx.world!) && !ctx.ui.clubView
export const eventName = (world: World): string => (world.afl ? LEAGUES[leagueKey(world.afl)].short : '대표팀')

export const eventTitle = (world: World) => world.afl
  ? h('h3', {}, aflEmblem(world.afl.mine, leagueKey(world.afl)), `${LEAGUES[leagueKey(world.afl)].name} · ${LEAGUES[leagueKey(world.afl)].teams[world.afl.mine]}`)
  : h('h3', {}, nationEmblem(myNation(world)), `${TOURNAMENT_KO[world.intl!.kind]} · ${nationalTeamName(myNation(world))}`)

/** 일정 화면의 대회 달력 */
export function intlCalendarDays(world: World): CalDay[] {
  return intlScheduleRows(world).map(r => {
    const [, month, dom] = /(\d+)월 (\d+)일/.exec(r.date)!
    return {
      month: Number(month), dom: Number(dom), label: r.today ? `${r.date} 오늘` : r.date, today: r.today, home: !!r.opponent && r.home,
      name: r.opponent ? `${r.home ? '' : '@'}${r.opponent}` : undefined, result: r.result, note: r.round,
      head: ['라운드', '상대', '장소', '결과'],
      cells: [r.round, r.nation ? nationLabel(r.nation) : r.opponent ? aflLabel(world, LEAGUES[leagueKey(world.afl!)].teams.indexOf(r.opponent)) : r.result ? '-' : '대진 미정', r.opponent ? (r.home ? '홈' : '원정') : '', r.result],
    }
  })
}

function aflStandingsView(world: World): HTMLElement {
  const s = world.afl!, league = LEAGUES[leagueKey(s)]
  const game = (g: AflGame) => h('span', {}, aflLabel(world, g.home), g.runs ? ` ${g.runs[0]} : ${g.runs[1]} ` : ' vs ', aflLabel(world, g.away))
  const bracket = s.games.slice(AFL.games).flatMap((day, i) => day.map(g => [league.rounds[i], game(g)]))
  const rows = aflTable(world)
  const t = table(['팀', '승', '패', '득실'], rows.map(r => [aflLabel(world, r.team), r.w, r.l, r.diff > 0 ? `+${r.diff}` : r.diff]))
  t.querySelectorAll('tbody tr')[rows.findIndex(r => r.team === s.mine)]?.classList.add('mine')
  return h('div', { className: 'cols' }, h('div', {}, h('h3', {}, league.name), t), h('div', {}, h('h3', {}, '대진'),
    bracket.length ? table(['라운드', '경기'], bracket) : h('p', {}, `정규 ${AFL.games}경기가 끝나면 ${s.league ? '상위 4팀' : '6팀'} 토너먼트 대진이 나옵니다.`)))
}

export function intlStandingsView(world: World): HTMLElement {
  if (world.afl) return aflStandingsView(world)
  const s = world.intl!, nation = myNation(world)
  const game = (g: IntlGame) => h('span', {}, nationLabel(g.home), g.runs ? ` ${g.runs[0]} : ${g.runs[1]} ` : ' vs ', nationLabel(g.away))
  const names = roundNames(s)
  const bracket = s.games.slice(poolDays(s)).flatMap((day, i) => day.map(g => [names[poolDays(s) + i], game(g)]))
  const tables = (groups: Nationality[][], stage: number, title: (n: number) => string) => intlGroups(world, groups, stage).map((rows, n) => {
    const t = table(['팀', '승', '패', '득실'], rows.map(r => [nationLabel(r.nation), r.w, r.l, r.diff > 0 ? `+${r.diff}` : r.diff]))
    t.querySelectorAll('tbody tr')[rows.findIndex(r => r.nation === nation)]?.classList.add('mine')
    return h('section', {}, h('h3', {}, title(n)), t)
  })
  // 지금 단계의 표를 위에 둔다
  return h('div', { className: 'cols' }, h('div', {}, ...(s.super ? tables([s.super], 2, () => '슈퍼라운드') : []),
    ...(s.second ? tables(s.second, 1, n => `2라운드 ${'EF'[n]}조`) : []), ...tables(s.groups, 0, n => `${'ABCD'[n]}조`)), h('div', {}, h('h3', {}, '대진'),
    bracket.length ? table(['라운드', '경기'], bracket) : h('p', {}, `조별 리그가 끝나면 ${names[poolDays(s)]} 대진이 나옵니다.`)))
}
