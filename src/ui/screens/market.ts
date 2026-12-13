import { TEAMS } from '../../data/teams'
import type { Ctx } from '../app'
import { h, table } from '../dom'
import { withEmblem } from '../emblem'
import { faRows, formatDate, formatSalary, payrollRows, transferItems } from '../format'

export function renderMarket(ctx: Ctx): HTMLElement {
  const w = ctx.world!
  const news = transferItems(w), fa = faRows(w, 15)
  const name = (id: string) => TEAMS.find(t => t.id === id)!.nameKo
  return h('main', {},
    h('h2', {}, '이적시장'),
    h('div', { className: 'cols' }, h('div', {},
    h('h3', {}, '이적 소식'),
    news.length ? h('div', { className: 'scroll' }, h('ul', { className: 'news' }, ...news.map(n => h('li', {}, `${n.year}년 ${formatDate(n.dayIndex)} — ${n.text}`)))) : h('p', {}, '이적 소식이 없습니다.'),
    ), h('div', {},
    h('h3', {}, 'FA 시장 (상위 15명)'),
    fa.length ? table(['이름', '포지션', '나이', '종합', '희망 연봉'], fa.map(r => [r.name, r.position, r.age, r.ovr, formatSalary(r.ask)])) : h('p', {}, '지금은 FA 선수가 없습니다.'),
    h('h3', {}, '구단 연봉'),
    table(['팀', '총액', '예산', '사치세', '여유'], payrollRows(w).map(r => [withEmblem(r.teamId, (r.teamId === w.me.teamId ? '★ ' : '') + name(r.teamId)), formatSalary(r.payroll), formatSalary(r.budget), formatSalary(r.tax), formatSalary(r.room)])))))
}
