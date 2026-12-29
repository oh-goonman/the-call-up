import { checkedBody } from '../checks'
import { TEAMS, teamDisplayName } from '../../data/teams'
import { localize } from '../../units'
import type { NewsGroup, NewsItem, World } from '../../career/world'
import type { Ctx } from '../app'
import { h } from '../dom'
import { emblem, leagueAvatar } from '../emblem'
import { authorOf, bodyOf, clubItems, marketPosts, newsWhen, officeItems, splitNames, unreadTabs } from '../format'
import { showPlayer } from '../player-dialog'
import { tabBar, tabbed } from '../shell'

/** 문장 속 선수 이름은 누르면 선수 정보가 뜨는 버튼으로 */
const withNames = (w: World, store: Ctx['store'], text: string, refs?: Record<string, string>): (Node | string)[] =>
  splitNames(localize(text), refs).map(p => typeof p === 'string' ? p : h('button', { type: 'button', className: 'link', onclick: () => showPlayer(w, p.id, store) }, p.name))

function avatarOf(w: World, kind: 'league' | 'team' | 'letter', name: string): HTMLElement {
  if (kind === 'league') return leagueAvatar()
  return kind === 'team' ? h('span', { className: 'avatar team', 'aria-hidden': 'true' }, emblem(w.me.teamId)) : h('span', { className: 'avatar', 'aria-hidden': 'true' }, [...name][0])
}

const isClubs = (groups: NewsGroup[]) => groups.every(g => TEAMS.some(t => teamDisplayName(t.id, 'MLB') === g.head))

/** 게시글 하나: 본문, 상세 줄, 구단별 목록(첫 칸 아래는 접힘) */
function article(w: World, store: Ctx['store'], n: NewsItem): HTMLElement {
  const a = authorOf(w, n)
  const list = (lines: string[]) => h('ul', {}, ...lines.map(t => h('li', {}, ...withNames(w, store, t, n.refs))))
  const [first, ...rest] = n.groups ?? []
  const tag = n.tag && !n.title ? h('b', { className: 'tag' }, n.tag) : null
  return h('div', { className: 'post' },
    avatarOf(w, a.avatar, a.name),
    h('div', {},
      h('div', { className: 'by' }, h('b', {}, a.name), h('span', {}, `${a.handle} · ${newsWhen(n)}`)),
      n.title ? h('h2', {}, n.title) : null,
      n.title ? h('p', {}, ...withNames(w, store, n.text, n.refs)) : h('div', { className: 'body' }, ...(tag ? [tag, ' '] : []), ...checkedBody(bodyOf(n), line => withNames(w, store, line, n.refs))),
      n.lines ? list(n.lines) : null,
      first ? h('div', {}, h('h4', {}, first.head), list(first.lines)) : null,
      // 회의록처럼 모두 읽어야 하는 글은 접지 않는다
      ...(n.open ? rest.map(g => h('div', {}, h('h4', {}, g.head), list(g.lines))) : []),
      !n.open && rest.length ? h('details', {}, h('summary', {}, isClubs(rest) ? `다른 구단 ${rest.length}곳 보기` : `${rest.length}개 더 보기`),
        ...rest.flatMap(g => [h('h4', {}, g.head), list(g.lines)])) : null))
}

// shortcut: 안 읽었던 것은 날짜·종류로만 가려서 같은 날 같은 종류는 함께 굵게 보인다. 거슬리면 NewsItem에 id를 둔다
const dayKey = (n: NewsItem) => `${n.year}|${n.dayIndex}|${n.week}|${n.kind}`
const itemKey = (n: NewsItem) => `${dayKey(n)}|${n.title ?? n.text}`
let fresh = new Set<string>()
const opened = new Set<string>()
const selected: Record<string, string> = {}

/** 탭을 열며 읽음으로 바뀐 소식. 눌러 보기 전까지 목록에서 굵게 둔다 */
export function noteFresh(items: NewsItem[]): void {
  fresh = new Set(items.map(dayKey))
  opened.clear()
}

const TABS = [['market', '이적시장'], ['office', 'MLB'], ['club', '구단']] as const

export function renderInbox(ctx: Ctx): HTMLElement {
  const w = ctx.world!
  const tab = ctx.ui.inboxTab ?? 'market'
  const items = tab === 'market' ? marketPosts(w) : tab === 'club' ? clubItems(w) : officeItems(w)
  const count = unreadTabs(w)
  // 탭을 열면 저장에는 읽음으로 남으므로, 여기서는 이 탭의 굵은 표시를 지운다
  const unopened = (n: NewsItem) => fresh.has(dayKey(n)) && !opened.has(itemKey(n))
  const readAll = h('button', { type: 'button', onclick: () => { items.forEach(n => opened.add(itemKey(n))); items.forEach((n, i) => mark(n, rows[i])) } }, '모두 읽기') as HTMLButtonElement
  const bar = tabBar(TABS.map(([id, label]) => [id, label, count[id]] as const), tab, id => { ctx.ui.inboxTab = id; ctx.refresh() }, readAll)
  if (!items.length) { readAll.disabled = true; return tabbed('inbox', bar, h('p', {}, '소식이 없습니다.')) }
  const body = h('article', {})
  const rows = items.map(n => h('button', { type: 'button', onclick: () => open(n) },
    h('i', {}), h('small', { title: newsWhen(n) }, newsWhen(n).replace(/^\d+년 /, '').replace(/ .요일$/, '')), h('span', {}, authorOf(w, n).name), h('span', {}, localize(n.title ?? bodyOf(n)))))
  const mark = (n: NewsItem, row: HTMLElement) => {
    const on = itemKey(n) === selected[tab]
    row.setAttribute('aria-pressed', String(on))
    row.classList.toggle('new', !on && unopened(n))
    readAll.disabled = !items.some(x => itemKey(x) !== selected[tab] && unopened(x))
  }
  const open = (n: NewsItem) => {
    selected[tab] = itemKey(n); opened.add(itemKey(n))
    body.replaceChildren(article(w, ctx.store, n))
    items.forEach((x, i) => mark(x, rows[i]))
  }
  const current = items.find(n => itemKey(n) === selected[tab]) ?? items[0]
  selected[tab] = itemKey(current)
  body.replaceChildren(article(w, ctx.store, current))
  items.forEach((n, i) => mark(n, rows[i]))
  return tabbed('inbox', bar, h('div', { className: 'mail' }, h('div', { className: 'list' }, ...rows), body))
}
