import { intlSideIds, myNation, type IntlGame } from '../career/intl/tournament'
import { TOURNAMENT_KO } from '../career/intl/offseason'
import { overall } from '../career/overall'
import { POSITION_KO } from '../career/rules'
import { clubKey, type World } from '../career/world'
import { LEVELS, TEAMS, teamDisplayName, type Nationality } from '../data/teams'
import type { Ctx } from './app'
import { h, table } from './dom'
import { nationEmblem } from './emblem'
import { intlHeader, NATIONALITY_KO, nationalTeam, nationalTeamName } from './format'

// 게임에는 다른 리그가 없어, 빈자리를 채운 임시 선수를 자국 리그 선수로 적는다
const HOME_LEAGUE: Partial<Record<Nationality, string>> = { KOR: 'KBO', JPN: 'NPB' }

const ROUND_KO = ['조별 리그', '조별 리그', '조별 리그', '4강', '결승']

export function intlRosterRows(world: World): { name: string; position: string; age: number; ovr: number; team: string; status: string }[] {
  return intlSideIds(world).map(id => {
    const p = world.players[id], mine = id === world.me.playerId
    let team = world.intl!.temps.includes(id) ? HOME_LEAGUE[p.nationality] ?? '해외 리그' : '무소속'
    if (!(mine && world.me.freeAgent)) for (const t of TEAMS) for (const l of LEVELS) if (world.clubs[clubKey(t.id, l)]?.includes(id)) team = teamDisplayName(t.id, l)
    return { name: mine ? `★ ${p.name}` : p.name, position: p.position === 'P' ? '투수' : POSITION_KO[p.position], age: p.age, ovr: Math.round(overall(p)), team, status: world.status[id].injury ? '부상' : '' }
  })
}

export function intlScheduleRows(world: World): { date: string; round: string; opponent: Nationality | null; home: boolean; result: string; today: boolean }[] {
  const s = world.intl!, nation = myNation(world)
  return ROUND_KO.map((round, day) => {
    const games = s.games[day]
    const g = games?.find(x => x.home === nation || x.away === nation)
    const home = g?.home === nation
    const [mine, theirs] = g?.runs ? (home ? g.runs : [g.runs[1], g.runs[0]]) : [null, null]
    return {
      date: intlHeader(world, day)!.split(' · ')[0], round, home,
      opponent: g ? (home ? g.away : g.home) : null,
      // 대진이 나왔는데 내 나라가 없으면 탈락
      result: mine !== null ? `${mine > theirs! ? '승' : '패'} ${mine}:${theirs}` : !g && games ? '진출 실패' : '',
      today: day === s.day,
    }
  })
}

export function intlGroups(world: World): { nation: Nationality; w: number; l: number; diff: number }[][] {
  const s = world.intl!, games = s.games.slice(0, 3).flat().filter(g => g.runs)
  return s.groups.map(group => group.map(nation => {
    const row = { nation, w: 0, l: 0, diff: 0 }
    for (const g of games) if (g.home === nation || g.away === nation) {
      const d = (g.runs![0] - g.runs![1]) * (g.home === nation ? 1 : -1)
      row.diff += d; if (d > 0) row.w++; else row.l++
    }
    return row
  }).sort((a, b) => b.w - a.w || b.diff - a.diff))
}

const nationLabel = (n: Nationality) => h('span', {}, nationEmblem(n), NATIONALITY_KO[n])

/** 대회 중에는 대표팀을 먼저 보여 주고 소속팀으로 바꿔 볼 수 있다. 대회 중이 아니면 null */
export function intlTabs(ctx: Ctx): HTMLElement | null {
  if (!nationalTeam(ctx.world!)) return null
  const tab = (label: string, club: boolean) => h('button', { className: !!ctx.ui.clubView === club ? 'on' : '', 'aria-pressed': String(!!ctx.ui.clubView === club),
    onclick: () => { ctx.ui.clubView = club; ctx.refresh() } }, label)
  return h('div', { className: 'row tabs' }, tab('대표팀', false), tab('소속팀', true))
}

export const showNation = (ctx: Ctx): boolean => !!nationalTeam(ctx.world!) && !ctx.ui.clubView

const title = (world: World) => `${TOURNAMENT_KO[world.intl!.kind]} · ${nationalTeamName(myNation(world))}`

export function renderIntlRoster(ctx: Ctx): HTMLElement {
  const w = ctx.world!
  return h('main', {}, h('h2', {}, '선수단'), intlTabs(ctx),
    h('h3', {}, nationEmblem(myNation(w)), title(w)),
    table(['이름', '포지션', '나이', '종합', '소속', '상태'], intlRosterRows(w).map(r => [r.name, r.position, r.age, r.ovr, r.team, r.status])))
}

export function renderIntlSchedule(ctx: Ctx): HTMLElement {
  const w = ctx.world!
  const rows = intlScheduleRows(w)
  const box = table(['날짜', '라운드', '상대', '장소', '결과'], rows.map(r => [
    r.today ? `${r.date} 오늘` : r.date, r.round, r.opponent ? nationLabel(r.opponent) : r.result ? '-' : '대진 미정', r.opponent ? (r.home ? '홈' : '원정') : '', r.result]))
  box.querySelectorAll('tbody tr')[rows.findIndex(r => r.today)]?.classList.add('today')
  return h('main', {}, h('h2', {}, '일정'), intlTabs(ctx), h('h3', {}, nationEmblem(myNation(w)), title(w)), box)
}

export function renderIntlStandings(ctx: Ctx): HTMLElement {
  const w = ctx.world!, s = w.intl!, nation = myNation(w)
  const game = (g: IntlGame) => h('span', {}, nationLabel(g.home), g.runs ? ` ${g.runs[0]} : ${g.runs[1]} ` : ' vs ', nationLabel(g.away))
  const bracket = [...(s.games[3] ?? []).map(g => ['4강', game(g)]), ...(s.games[4] ?? []).map(g => ['결승', game(g)])]
  return h('main', { className: 'league' }, h('h2', {}, '팀 순위'), intlTabs(ctx),
    h('div', { className: 'cols' }, h('div', {}, ...intlGroups(w).map((rows, n) => {
      const t = table(['팀', '승', '패', '득실'], rows.map(r => [nationLabel(r.nation), r.w, r.l, r.diff > 0 ? `+${r.diff}` : r.diff]))
      t.querySelectorAll('tbody tr')[rows.findIndex(r => r.nation === nation)]?.classList.add('mine')
      return h('section', {}, h('h3', {}, `${n ? 'B' : 'A'}조`), t)
    })), h('div', {}, h('h3', {}, '대진'),
      bracket.length ? table(['라운드', '경기'], bracket) : h('p', {}, '조별 리그가 끝나면 4강 대진이 나옵니다.'))))
}
