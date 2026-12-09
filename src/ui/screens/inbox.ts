import type { Ctx } from '../app'
import { h } from '../dom'
import { formatDate } from '../format'

export function renderInbox(ctx: Ctx): HTMLElement {
  const w = ctx.world!
  return h('main', {}, h('h2', {}, '소식함'),
    w.news.length ? h('ul', { className: 'news' }, ...[...w.news].reverse().map(n => h('li', {}, `${n.year}년 ${formatDate(n.dayIndex)} — ${n.text}`))) : h('p', {}, '소식이 없습니다.'))
}
