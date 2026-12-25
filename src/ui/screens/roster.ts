import { teamDisplayName, teamById } from '../../data/teams'
import { inEvent } from '../../career/event-day'
import { clubKey } from '../../career/world'
import type { Ctx } from '../app'
import { h } from '../dom'
import { emblem } from '../emblem'
import { rosterRows, squadPlayer, type SquadPlayer } from '../format'
import { showPlayer } from '../player-dialog'
import { tabBar, tabbed } from '../shell'
import { eventName, eventTitle, intlRosterRows, rosterTable, showEvent } from '../tournament'

// width는 고정 열 너비(px). 정렬해도 표가 덜컹거리지 않는다
type Column = { head: string; width: number; value: (p: SquadPlayer) => string | number }
const BASE: Column[] = [
  { head: '번호', width: 56, value: p => p.number }, { head: '이름', width: 150, value: p => p.name }, { head: '국적', width: 116, value: p => p.nation },
  { head: '포지션', width: 80, value: p => p.position }, { head: '투/타', width: 76, value: p => p.hand }, { head: '나이', width: 56, value: p => p.age },
  { head: '종합', width: 56, value: p => p.ovr }, { head: '상태', width: 150, value: p => p.health }, { head: '연봉 · 계약', width: 190, value: p => p.deal },
]
const ORDER = ['투수', '포수', '1루수', '2루수', '3루수', '유격수', '좌익수', '중견수', '우익수', '지명타자']
/** 포지션순, 같으면 종합이 높은 순 */
export const byPosition = (a: SquadPlayer, b: SquadPlayer): number => ORDER.indexOf(a.position) - ORDER.indexOf(b.position) || b.ovr - a.ovr

/** 머리글을 누르면 그 열로 정렬한다. 같은 열을 다시 누르면 방향이 바뀐다 */
function squadTable(ctx: Ctx, rows: SquadPlayer[], columns: Column[]): HTMLElement {
  const w = ctx.world!, sort = ctx.ui.rosterSort
  const view = [...rows].sort((a, b) => {
    if (!sort) return byPosition(a, b)
    if (columns[sort.col].head === '포지션') return sort.dir * (ORDER.indexOf(a.position) - ORDER.indexOf(b.position)) || b.ovr - a.ovr
    const x = columns[sort.col].value(a), y = columns[sort.col].value(b)
    return sort.dir * (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'ko'))
  })
  const head = columns.map((c, i) => h('th', {}, h('button', { type: 'button', className: 'link', onclick: () => { ctx.ui.rosterSort = { col: i, dir: sort?.col === i ? (-sort.dir as 1 | -1) : 1 }; ctx.refresh() } },
    c.head, h('span', { className: 'arrow' }, sort?.col === i ? (sort.dir === 1 ? '▲' : '▼') : ''))))
  const nameCol = BASE.findIndex(c => c.head === '이름')
  const el = h('table', { className: 'fixed' },
    h('colgroup', {}, ...columns.map(c => { const col = h('col', {}); col.style.width = `${c.width}px`; return col })),
    h('thead', {}, h('tr', {}, ...head)),
    h('tbody', {}, ...view.map(p => h('tr', p.id === w.me.playerId ? { className: 'mine' } : {}, ...columns.map((c, i) => h('td', {}, i === nameCol
      ? h('button', { type: 'button', className: 'link', onclick: () => showPlayer(w, p.id, ctx.store) }, p.id === w.me.playerId ? `★ ${p.name}` : p.name)
      : String(c.head === '번호' ? p.number || '#' : c.value(p))))))))
  el.style.width = `${columns.reduce((n, c) => n + c.width, 0)}px`
  return h('div', { className: 'scroll' }, el)
}

export function renderRoster(ctx: Ctx): HTMLElement {
  const w = ctx.world!, event = showEvent(ctx)
  const tab = ctx.ui.rosterTab ?? 'mine'
  type Tab = 'event' | 'mine' | 'forty'
  const bar = tabBar<Tab>([...inEvent(w) ? [['event', eventName(w)] as const] : [], ['mine', '내 클럽'], ['forty', '40인 명단']], event ? 'event' : tab,
    id => { ctx.ui.clubView = id !== 'event'; if (id !== 'event') ctx.ui.rosterTab = id; delete ctx.ui.rosterSort; ctx.refresh() })
  if (event) return tabbed('roster', bar, eventTitle(w), rosterTable(intlRosterRows(w)))
  if (tab === 'mine') {
    const ids = w.clubs[clubKey(w.me.teamId, w.me.level)]
    return tabbed('roster', bar, h('h3', {}, emblem(w.me.teamId), `${teamDisplayName(w.me.teamId, w.me.level)} · ${ids.length}명`),
      squadTable(ctx, ids.map(id => squadPlayer(w, id)), BASE))
  }
  const rows = rosterRows(w, w.me.teamId), by = new Map(rows.map(r => [r.id, r]))
  const cols: Column[] = [...BASE, { head: '소속', width: 170, value: p => by.get(p.id)!.level }, { head: '서비스(년)', width: 90, value: p => by.get(p.id)!.serviceYears },
    { head: '옵션(년)', width: 76, value: p => by.get(p.id)!.optionsLeft }]
  return tabbed('roster', bar, h('h3', {}, emblem(w.me.teamId), `${teamById(w.me.teamId).nameKo} 40인 명단 · ${rows.length}명`),
    squadTable(ctx, rows.map(r => squadPlayer(w, r.id)), cols))
}
