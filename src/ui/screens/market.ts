import { teamById } from '../../data/teams'
import type { Ctx } from '../app'
import { h, table } from '../dom'
import { withEmblem } from '../emblem'
import { faRows, formatSalary, payrollRows } from '../format'
import { tabBar, tabbed } from '../shell'
import { pagedTable } from '../paged'
import { dropdown } from '../dropdown'
import { showPlayer } from '../player-dialog'
import { posKo } from '../../career/rules'

const TABS = [['fa', 'FA 시장'], ['payroll', '구단 연봉']] as const
// 다시 그려도 고른 거르기가 남는다
let state: 'open' | 'signed' | 'all' = 'open', pos = 'all'

export function renderMarket(ctx: Ctx): HTMLElement {
  const w = ctx.world!
  const tab = ctx.ui.marketTab ?? 'fa'
  const name = (id: string) => teamById(id).nameKo
  const team = (id: string | null, none: string) => (id ? withEmblem(id, name(id)) : none)
  const bar = tabBar(TABS, tab, id => { ctx.ui.marketTab = id; ctx.refresh() })
  if (tab === 'fa') {
    // 풀 전체를 시장 가치 순으로: 계약 여부·포지션으로 거르고 쪽으로 나눈다
    const all = faRows(w)
    const rows = all.filter(r => (state === 'all' || (state === 'open') === !r.to) && (pos === 'all' || (pos === 'P' ? r.pos === 'P' : r.pos === pos)))
    const positions = [...new Set(all.map(r => r.pos))]
    const tool = h('div', { className: 'row', style: 'flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:8px' },
      h('div', { className: 'tabs' }, ...([['open', `미계약 ${all.filter(r => !r.to).length}`], ['signed', `계약 완료 ${all.filter(r => r.to).length}`], ['all', '전체']] as const)
        .map(([k, t]) => h('button', { type: 'button', 'aria-pressed': String(state === k), onclick: () => { state = k; ctx.refresh() } }, t))),
      dropdown('포지션', [{ value: 'all', label: '모든 포지션' }, ...positions.map(p => ({ value: p, label: posKo(p) }))], pos, v => { pos = v; ctx.refresh() }))
    const body = rows.length ? pagedTable('market:fa', ['이름', '포지션', '나이', '종합', '원 소속', '계약 팀', '계약 내용'], rows.map(r => [
      h('button', { type: 'button', className: 'link', onclick: () => showPlayer(w, r.id, ctx.store) }, r.name), r.position, r.age, r.ovr,
      r.from ? h('span', {}, team(r.from, '-'), r.cut ? ' (방출)' : '') : '-', team(r.to, '미계약'), r.terms ?? '-']), 25)
      : h('p', {}, all.length ? '조건에 맞는 선수가 없습니다.' : '지금은 FA 선수가 없습니다.')
    return tabbed('market', bar, tool, body, h('p', { className: 'note' }, '시장 가치 순입니다. (방출)은 계약이 끝나서가 아니라 논텐더·웨이버 방출이나 다른 선수 영입에 밀려 풀에 들어온 선수입니다. 이름을 누르면 선수 정보가 뜹니다.'))
  }
  const rows = payrollRows(w)
  const box = table(['팀', '총액', '예산', '사치세', '여유'], rows.map(r => [withEmblem(r.teamId, (r.teamId === w.me.teamId ? '★ ' : '') + name(r.teamId)),
    formatSalary(r.payroll), formatSalary(r.budget), formatSalary(r.tax), formatSalary(r.room)]))
  box.querySelectorAll('tbody tr')[rows.findIndex(r => r.teamId === w.me.teamId)]?.classList.add('mine')
  return tabbed('market', bar, box)
}
