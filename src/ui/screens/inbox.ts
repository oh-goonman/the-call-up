import type { Ctx } from '../app'
import { h } from '../dom'
import { table } from '../dom'
import { formatDate, formatNpcRows, inboxItems } from '../format'

export function renderInbox(ctx: Ctx): HTMLElement {
  const w = ctx.world!
  const npcs = formatNpcRows(w), news = inboxItems(w)
  return h('main', {}, h('h2', {}, '소식함'),
    h('div', { className: 'cols' }, h('div', {},
    h('h3', {}, '사람들'), table(['역할', '이름', '신뢰도'], npcs.map(n => [n.role, n.name, n.trust])),
    ...npcs.filter(n => n.memory.length).map(n => h('details', {}, h('summary', {}, `${n.role} ${n.name}의 기억`), h('ul', {}, ...n.memory.map(m => h('li', {}, m))))),
    ), h('div', {},
    h('h3', {}, '소식'),
    news.length ? h('ul', { className: 'news' }, ...news.map(n => h('li', {}, `${n.year}년 ${formatDate(n.dayIndex)} — ${n.text}`))) : h('p', {}, '소식이 없습니다.'))))
}
