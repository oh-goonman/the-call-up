import { teamDisplayName, teamById } from '../../data/teams'
import { clubKey } from '../../career/world'
import type { Ctx } from '../app'
import { h } from '../dom'
import { emblem } from '../emblem'
import { rosterRows, squadPlayer, type SquadPlayer } from '../format'
import { showPlayer } from '../player-dialog'
import { intlTabs, renderIntlRoster, showEvent } from '../tournament'

type Column = { head: string; value: (p: SquadPlayer) => string | number }
const BASE: Column[] = [
  { head: '번호', value: p => p.number }, { head: '이름', value: p => p.name }, { head: '국적', value: p => p.nation }, { head: '포지션', value: p => p.position },
  { head: '투/타', value: p => p.hand }, { head: '나이', value: p => p.age }, { head: '종합', value: p => p.ovr }, { head: '상태', value: p => p.health },
  { head: '연봉 · 계약', value: p => p.deal },
]

/** 머리글을 누르면 그 열로 정렬한다. 같은 열을 다시 누르면 방향이 바뀐다 */
function squadTable(ctx: Ctx, rows: SquadPlayer[], columns: Column[]): HTMLElement {
  const w = ctx.world!, sort = ctx.ui.rosterSort
  const view = !sort ? rows : [...rows].sort((a, b) => {
    const x = columns[sort.col].value(a), y = columns[sort.col].value(b)
    return sort.dir * (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'ko'))
  })
  const head = columns.map((c, i) => h('th', {}, h('button', { type: 'button', className: 'link', onclick: () => { ctx.ui.rosterSort = { col: i, dir: sort?.col === i ? (-sort.dir as 1 | -1) : 1 }; ctx.refresh() } },
    c.head + (sort?.col === i ? (sort.dir === 1 ? ' ▲' : ' ▼') : ''))))
  const nameCol = BASE.findIndex(c => c.head === '이름')
  return h('div', { className: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, ...head)),
    h('tbody', {}, ...view.map(p => h('tr', {}, ...columns.map((c, i) => h('td', {}, i === nameCol
      ? h('button', { type: 'button', className: 'link', onclick: () => showPlayer(w, p.id) }, p.id === w.me.playerId ? `★ ${p.name}` : p.name)
      : String(c.value(p)))))))))
}

export function renderRoster(ctx: Ctx): HTMLElement {
  const w = ctx.world!
  if (showEvent(ctx)) return renderIntlRoster(ctx)
  const tab = ctx.ui.rosterTab ?? 'mine'
  const choose = (id: 'mine' | 'forty', label: string) => h('button', { className: tab === id ? 'on' : '', 'aria-pressed': String(tab === id),
    onclick: () => { ctx.ui.rosterTab = id; delete ctx.ui.rosterSort; ctx.refresh() } }, label)
  const body = tab === 'mine'
    ? [h('h3', {}, emblem(w.me.teamId), `내 클럽 명단 — ${teamDisplayName(w.me.teamId, w.me.level)}`),
      squadTable(ctx, w.clubs[clubKey(w.me.teamId, w.me.level)].map(id => squadPlayer(w, id)), BASE)]
    : (() => {
      const rows = rosterRows(w, w.me.teamId), by = new Map(rows.map(r => [r.id, r]))
      const cols: Column[] = [...BASE, { head: '소속', value: p => by.get(p.id)!.level }, { head: '서비스(년)', value: p => by.get(p.id)!.serviceYears }, { head: '옵션(년)', value: p => by.get(p.id)!.optionsLeft }]
      return [h('h3', {}, emblem(w.me.teamId), `40인 명단 — ${teamById(w.me.teamId).nameKo}`), squadTable(ctx, rows.map(r => squadPlayer(w, r.id)), cols)]
    })()
  return h('main', {}, h('h2', {}, '선수단'), intlTabs(ctx), h('div', { className: 'row' }, choose('mine', '내 클럽'), choose('forty', '40인 명단')), ...body)
}
