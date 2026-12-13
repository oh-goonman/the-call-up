import type { NewsItem, World } from '../../career/world'
import type { Ctx } from '../app'
import { h } from '../dom'
import { table } from '../dom'
import { formatDate, formatNpcRows, inboxItems, tweetOf } from '../format'

function tweet(w: World, n: NewsItem): HTMLElement {
  const t = tweetOf(w, n)
  return h('li', { className: 'tweet' },
    h('span', { className: 'avatar', 'aria-hidden': 'true' }, [...t.name][0]),
    h('div', {},
      h('div', { className: 'by' }, h('b', {}, t.name), h('span', {}, `${t.handle} · ${n.year}년 ${formatDate(n.dayIndex)}`)),
      h('p', {}, t.body),
      t.popularity ? h('span', { className: 'pop' }, `인기도 ${t.popularity}`) : null))
}

export function renderInbox(ctx: Ctx): HTMLElement {
  const w = ctx.world!
  const npcs = formatNpcRows(w), news = inboxItems(w)
  return h('main', {}, h('h2', {}, '소식함'),
    h('div', { className: 'cols' }, h('div', {},
    h('h3', {}, '사람들'), table(['역할', '이름', '신뢰도'], npcs.map(n => [n.role, n.name, n.trust])),
    ), h('div', {},
    h('h3', {}, '소식'),
    news.length ? h('ul', { className: 'news' }, ...news.map(n => n.kind === 'media' ? tweet(w, n) : h('li', {}, `${n.year}년 ${formatDate(n.dayIndex)} — ${n.text}`))) : h('p', {}, '소식이 없습니다.'))))
}
