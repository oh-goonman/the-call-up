import { LEAGUES, leagueKey } from '../career/fall-leagues'
import { dayBrief } from '../career/career'
import { eventGame, inEvent } from '../career/event-day'
import type { World } from '../career/world'
import { shownNumber } from '../career/numbers'
import { h } from './dom'
import { FALL_COLOR, NATION_COLOR, TEAM_ACCENT, TEAM_COLOR } from './emblem'
import { dayHeader, nationalTeam, saveSummary } from './format'
import { posKo } from '../career/rules'

/* 모든 게임 화면의 공통 틀: 왼쪽 메뉴의 선수 표시와 상단 줄 */

export const NO_TEAM_COLOR = '#0c2340'

/** 대회 중이면 그 팀 색: AFL 팀, 국가대표(나라 색). 아니면 null */
const eventColor = (world: World): string | null => world.afl?.stage === 'play' ? FALL_COLOR[leagueKey(world.afl)][world.afl.mine] : nationalTeam(world) ? NATION_COLOR[nationalTeam(world)!] : null

export const teamColor = (world: World | null): string =>
  !world || world.me.retired ? NO_TEAM_COLOR : eventColor(world) ?? (world.me.freeAgent ? NO_TEAM_COLOR : TEAM_COLOR[world.me.teamId])

export const teamAccent = (world: World | null): string =>
  !world || world.me.retired || world.me.freeAgent || eventColor(world) ? '#fff' : TEAM_ACCENT[world.me.teamId]

export function sideNav(world: World, tabs: HTMLElement[]): HTMLElement {
  const me = world.players[world.me.playerId]
  const number = shownNumber(world, me.id)
  return h('nav', {},
    h('div', { className: 'me' }, h('b', {}, `${number ?? '#'} ${me.name}`), h('span', {}, `${posKo(me.position)} · ${me.age}세`), h('span', {}, world.afl?.stage === 'play' ? LEAGUES[leagueKey(world.afl)].teams[world.afl.mine] : saveSummary(world).team)),
    ...tabs)
}

/** 게임 전 화면(시작·소개·선수 만들기)의 남색 메뉴 */
export const introNav = (...items: HTMLElement[]): HTMLElement => h('nav', { className: 'intro' }, h('div', { className: 'title' }, '콜업'), ...items)
/** 누를 수 없는 진행 단계 표시 */
export const navStep = (label: string, on: boolean): HTMLElement => h('p', { className: on ? 'step on' : 'step', 'aria-current': on ? 'step' : undefined }, label)

/** 날짜와 오늘 상대. 하루가 아닌 화면에는 '하루로' */
export function topBar(world: World, onDay: () => void, busy: boolean): HTMLElement {
  return h('header', { className: 'bar' }, h('b', {}, world.me.retired ? '은퇴' : dayHeader(world)), h('span', {}, opponent(world)),
    h('button', { disabled: busy, onclick: onDay }, '하루로'))
}

/** 아직 치르지 않은 오늘 경기의 상대. 저녁이나 경기 없는 날에는 비운다 */
function opponent(world: World): string {
  if (world.me.retired || world.agenda?.stage === 'evening') return ''
  const g = inEvent(world) ? eventGame(world) : world.phase === 'offseason' ? null : dayBrief(world).game
  return g ? `vs ${g.opponent} · ${g.home ? '홈' : '원정'}` : ''
}

/** 상단 줄 아래의 탭 줄. right는 오른쪽 끝에 붙는 고르기 상자 */
export function tabBar<T extends string>(items: readonly (readonly [T, string, number?])[], current: T, pick: (id: T) => void, ...right: (Node | null)[]): HTMLElement {
  return h('div', { className: 'tabbar' },
    ...items.map(([id, label, count]) => h('button', { type: 'button', 'aria-pressed': String(id === current), onclick: () => pick(id) }, label,
      count ? h('span', { className: 'badge', 'aria-label': `새 알림 ${count}건` }, count > 99 ? '99+' : String(count)) : null)),
    ...right.some(Boolean) ? [h('div', { className: 'right' }, ...right)] : [])
}

/** 탭 줄 아래에 본문을 놓는 화면 */
export const tabbed = (className: string, bar: Node | null, ...body: (Node | null | false)[]): HTMLElement =>
  h('main', { className: `tabbed ${className}` }, bar, h('div', { className: 'pane' }, ...body))
