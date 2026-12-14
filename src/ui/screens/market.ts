import { weekDate } from '../../career/agenda'
import { TEAMS } from '../../data/teams'
import type { Ctx } from '../app'
import { h, table } from '../dom'
import { leagueAvatar, withEmblem } from '../emblem'
import { faRows, formatDate, formatSalary, marketPosts, payrollRows, type MarketPost } from '../format'
import { post } from './inbox'

/** 비시즌의 1~3월 주는 해가 넘어간 것으로 적는다 */
function when(n: MarketPost): string {
  if (n.week === undefined) return `${n.year}년 ${formatDate(n.dayIndex)}`
  const date = weekDate(n.week)
  return `${parseInt(date) < 4 ? n.year + 1 : n.year}년 ${date}`
}

const TABS = [['news', '이적 소식'], ['fa', 'FA 시장'], ['payroll', '구단 연봉']] as const

export function renderMarket(ctx: Ctx): HTMLElement {
  const w = ctx.world!
  const tab = ctx.ui.marketTab ?? 'news'
  const name = (id: string) => TEAMS.find(t => t.id === id)!.nameKo
  const team = (id: string | null, none: string) => (id ? withEmblem(id, name(id)) : none)
  const news = () => {
    const posts = marketPosts(w)
    return posts.length ? h('div', { className: 'scroll' }, h('ul', { className: 'news' }, ...posts.map(n => post('이적 속보', '@transfer_wire', when(n), leagueAvatar(),
      h('p', {}, n.body),
      n.lines.length ? h('details', {}, h('summary', {}, '보기'), h('ul', {}, ...n.lines.map(t => h('li', {}, t)))) : null)))) : h('p', {}, '이적 소식이 없습니다.')
  }
  const fa = () => {
    const rows = faRows(w, 15)
    return rows.length ? table(['이름', '포지션', '나이', '종합', '희망 연봉', '원 소속', '계약 팀'], rows.map(r => [r.name, r.position, r.age, r.ovr, formatSalary(r.ask), team(r.from, '-'), team(r.to, '미계약')])) : h('p', {}, '지금은 FA 선수가 없습니다.')
  }
  const payroll = () => table(['팀', '총액', '예산', '사치세', '여유'], payrollRows(w).map(r => [withEmblem(r.teamId, (r.teamId === w.me.teamId ? '★ ' : '') + name(r.teamId)), formatSalary(r.payroll), formatSalary(r.budget), formatSalary(r.tax), formatSalary(r.room)]))
  return h('main', { className: 'market' },
    h('h2', {}, '이적시장'),
    h('div', { className: 'row' }, ...TABS.map(([id, label]) => h('button', { className: tab === id ? 'on' : '', 'aria-pressed': String(tab === id),
      onclick: () => { ctx.ui.marketTab = id; ctx.refresh() } }, label))),
    tab === 'news' ? news() : tab === 'fa' ? fa() : payroll())
}
