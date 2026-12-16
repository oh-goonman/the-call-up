import { TEAMS, teamDisplayName } from '../../data/teams'
import type { NewsGroup, NewsItem, World } from '../../career/world'
import type { Ctx } from '../app'
import { h } from '../dom'
import { emblem, leagueAvatar } from '../emblem'
import { authorOf, bodyOf, marketPosts, mineItems, newsWhen, officeItems, playerInfo, splitNames, unreadTabs } from '../format'
import { openDialog } from '../modal'

/** 게시글 카드 하나 */
export function post(name: string, handle: string, when: string, avatar: HTMLElement | null, ...body: (HTMLElement | null)[]): HTMLElement {
  return h('li', { className: 'tweet' },
    avatar ?? h('span', { className: 'avatar', 'aria-hidden': 'true' }, [...name][0]),
    h('div', {}, h('div', { className: 'by' }, h('b', {}, name), h('span', {}, `${handle} · ${when}`)), ...body))
}

function showPlayer(w: World, id: string): void {
  const info = playerInfo(w, id)
  openDialog('ask player', info?.name ?? '선수 정보',
    h('h3', {}, info?.name ?? '선수 정보'),
    info ? h('dl', {}, ...info.rows.map(([k, v]) => h('div', {}, h('dt', {}, k), h('dd', {}, v)))) : h('p', {}, '이 선수의 정보를 찾을 수 없습니다.'))
}

/** 문장 속 선수 이름은 누르면 선수 정보가 뜨는 버튼으로 */
const withNames = (w: World, text: string, refs?: Record<string, string>): (Node | string)[] =>
  splitNames(text, refs).map(p => typeof p === 'string' ? p : h('button', { type: 'button', className: 'link', onclick: () => showPlayer(w, p.id) }, p.name))

function avatarOf(w: World, kind: 'league' | 'team' | 'letter'): HTMLElement | null {
  return kind === 'league' ? leagueAvatar() : kind === 'team' ? h('span', { className: 'avatar team', 'aria-hidden': 'true' }, emblem(w.me.teamId)) : null
}

const isClubs = (groups: NewsGroup[]) => groups.every(g => TEAMS.some(t => teamDisplayName(t.id, 'MLB') === g.head))

/** 제목 있는 소식의 본문 창: 본문, 상세 줄, 구단별 목록(첫 칸 아래는 접힘) */
function showNews(w: World, n: NewsItem): void {
  const a = authorOf(w, n)
  const list = (lines: string[]) => h('ul', {}, ...lines.map(t => h('li', {}, ...withNames(w, t, n.refs))))
  const [first, ...rest] = n.groups ?? []
  openDialog('news', n.title ?? '소식',
    h('ul', { className: 'news' }, post(a.name, a.handle, newsWhen(n), avatarOf(w, a.avatar), h('p', {}, h('b', {}, n.title)))),
    h('p', {}, n.text),
    n.lines ? list(n.lines) : null,
    first ? h('div', {}, h('h4', {}, first.head), list(first.lines)) : null,
    rest.length ? h('details', {}, h('summary', {}, isClubs(rest) ? `다른 구단 ${rest.length}곳 보기` : `${rest.length}개 더 보기`),
      ...rest.flatMap(g => [h('h4', {}, g.head), list(g.lines)])) : null)
}

function card(w: World, n: NewsItem): HTMLElement {
  const a = authorOf(w, n), { body, popularity } = bodyOf(w, n)
  const pop = popularity ? h('span', { className: 'pop' }, `인기도 ${popularity}`) : null
  const tag = n.tag && !n.title ? h('b', { className: 'tag' }, n.tag) : null
  const li = post(a.name, a.handle, newsWhen(n), avatarOf(w, a.avatar),
    n.title ? h('p', {}, h('b', {}, n.title)) : h('p', {}, ...(tag ? [tag, ' '] : []), ...withNames(w, body, n.refs)), pop)
  if (n.title) {
    li.classList.add('open')
    li.setAttribute('role', 'button'); li.tabIndex = 0
    li.onclick = () => showNews(w, n)
    li.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); showNews(w, n) } }
  }
  return li
}

const TABS = [['mine', '내 선수'], ['market', '이적시장'], ['office', 'MLB']] as const

export function renderInbox(ctx: Ctx): HTMLElement {
  const w = ctx.world!
  const tab = ctx.ui.inboxTab ?? 'mine'
  const items = tab === 'mine' ? mineItems(w) : tab === 'market' ? marketPosts(w) : officeItems(w)
  const count = unreadTabs(w)
  return h('main', {}, h('h2', {}, '소식함'),
    h('div', { className: 'row' }, ...TABS.map(([id, label]) => h('button', { className: tab === id ? 'on' : '', 'aria-pressed': String(tab === id),
      onclick: () => { ctx.ui.inboxTab = id; ctx.refresh() } }, label,
      count[id] ? h('span', { className: 'badge', 'aria-label': `새 알림 ${count[id]}건` }, count[id] > 99 ? '99+' : String(count[id])) : null))),
    items.length ? h('div', { className: 'scroll' }, h('ul', { className: 'news' }, ...items.map(n => card(w, n)))) : h('p', {}, '소식이 없습니다.'))
}
