import type { NewsItem, World } from '../../career/world'
import type { Ctx } from '../app'
import { h } from '../dom'
import { formatDate, formatNpcRows, inboxItems, tweetOf } from '../format'

/** 게시글 카드 하나 */
export function post(name: string, handle: string, when: string, avatar: HTMLElement | null, ...body: (HTMLElement | null)[]): HTMLElement {
  return h('li', { className: 'tweet' },
    avatar ?? h('span', { className: 'avatar', 'aria-hidden': 'true' }, [...name][0]),
    h('div', {}, h('div', { className: 'by' }, h('b', {}, name), h('span', {}, `${handle} · ${when}`)), ...body))
}

function tweet(w: World, n: NewsItem): HTMLElement {
  const t = tweetOf(w, n)
  return post(t.name, t.handle, `${n.year}년 ${formatDate(n.dayIndex)}`, null,
    h('p', {}, t.body),
    t.popularity ? h('span', { className: 'pop' }, `인기도 ${t.popularity}`) : null)
}

export function renderInbox(ctx: Ctx): HTMLElement {
  const w = ctx.world!
  const npcs = formatNpcRows(w), news = inboxItems(w)
  return h('main', {}, h('h2', {}, '소식함'),
    h('div', { className: 'cols' }, h('div', {},
    h('h3', {}, '사람들'), h('ul', { className: 'people' }, ...npcs.map(n => h('li', {},
      h('div', {}, h('b', {}, `${n.role} ${n.name}`), h('span', {}, `신뢰도 ${n.trust}`)),
      n.opinion ? h('p', {}, `“${n.opinion}”`) : null))),
    ), h('div', {},
    h('h3', {}, '소식'),
    news.length ? h('ul', { className: 'news' }, ...news.map(n => n.kind === 'media' ? tweet(w, n) : h('li', {}, `${n.year}년 ${formatDate(n.dayIndex)} — ${n.text}`))) : h('p', {}, '소식이 없습니다.'))))
}
