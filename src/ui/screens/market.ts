import { teamById } from '../../data/teams'
import type { Ctx } from '../app'
import { h, table } from '../dom'
import { withEmblem } from '../emblem'
import { faRows, formatSalary, payrollRows } from '../format'
import { tabBar, tabbed } from '../shell'

const TABS = [['fa', 'FA 시장'], ['payroll', '구단 연봉']] as const

export function renderMarket(ctx: Ctx): HTMLElement {
  const w = ctx.world!
  const tab = ctx.ui.marketTab ?? 'fa'
  const name = (id: string) => teamById(id).nameKo
  const team = (id: string | null, none: string) => (id ? withEmblem(id, name(id)) : none)
  const bar = tabBar(TABS, tab, id => { ctx.ui.marketTab = id; ctx.refresh() })
  if (tab === 'fa') {
    const rows = faRows(w, 15)
    return tabbed('market', bar, rows.length ? table(['이름', '포지션', '나이', '종합', '희망 연봉', '원 소속', '계약 팀'], rows.map(r => [r.name, r.position, r.age, r.ovr, formatSalary(r.ask), team(r.from, '-'),
      team(r.to, '미계약')])) : h('p', {}, '지금은 FA 선수가 없습니다.'))
  }
  const rows = payrollRows(w)
  const box = table(['팀', '총액', '예산', '사치세', '여유'], rows.map(r => [withEmblem(r.teamId, (r.teamId === w.me.teamId ? '★ ' : '') + name(r.teamId)),
    formatSalary(r.payroll), formatSalary(r.budget), formatSalary(r.tax), formatSalary(r.room)]))
  box.querySelectorAll('tbody tr')[rows.findIndex(r => r.teamId === w.me.teamId)]?.classList.add('mine')
  return tabbed('market', bar, box)
}
