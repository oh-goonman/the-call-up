import { weekDate } from '../../career/agenda'
import type { NewsItem, World } from '../../career/world'
import type { Ctx } from '../app'
import { h } from '../dom'
import { leagueAvatar } from '../emblem'
import { allItems, formatDate, marketPosts, mineItems, officeItems, tweetOf, type MarketPost } from '../format'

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

/** 비시즌의 1~3월 주는 해가 넘어간 것으로 적는다 */
function when(n: Pick<MarketPost, 'year' | 'dayIndex' | 'week'>): string {
  if (n.week === undefined) return `${n.year}년 ${formatDate(n.dayIndex)}`
  const date = weekDate(n.week)
  return `${parseInt(date) < 4 ? n.year + 1 : n.year}년 ${date}`
}

const line = (n: NewsItem): HTMLElement => h('li', {}, `${when(n)} — ${n.text}`)

const TABS = [['all', '전체'], ['mine', '내 선수'], ['market', '이적시장'], ['office', '사무국']] as const

export function renderInbox(ctx: Ctx): HTMLElement {
  const w = ctx.world!
  const tab = ctx.ui.inboxTab ?? 'all'
  const list = (items: NewsItem[], row: (n: NewsItem) => HTMLElement) => items.length ? h('ul', { className: 'news' }, ...items.map(row)) : h('p', {}, '소식이 없습니다.')
  const market = () => {
    const posts = marketPosts(w)
    return posts.length ? h('div', { className: 'scroll' }, h('ul', { className: 'news' }, ...posts.map(n => post('이적 속보', '@transfer_wire', when(n), leagueAvatar(),
      h('p', {}, n.body),
      n.lines.length ? h('details', {}, h('summary', {}, '보기'), h('ul', {}, ...n.lines.map(t => h('li', {}, t)))) : null)))) : h('p', {}, '이적 소식이 없습니다.')
  }
  const mine = (n: NewsItem) => n.kind === 'media' ? tweet(w, n) : line(n)
  return h('main', {}, h('h2', {}, '소식함'),
    h('div', { className: 'row' }, ...TABS.map(([id, label]) => h('button', { className: tab === id ? 'on' : '', 'aria-pressed': String(tab === id),
      onclick: () => { ctx.ui.inboxTab = id; ctx.refresh() } }, label))),
    tab === 'all' ? list(allItems(w), mine) : tab === 'mine' ? list(mineItems(w), mine) : tab === 'market' ? market() : list(officeItems(w), line))
}
