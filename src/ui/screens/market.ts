import { weekDate } from '../../career/agenda'
import { marketEstimate } from '../../career/agents'
import { ruleDecisions } from '../../career/decisions'
import { isFreeAgent, requestExtension } from '../../career/my-contract'
import type { World } from '../../career/world'
import { createNpcDecisions } from '../../npc/decisions'
import { TEAMS } from '../../data/teams'
import type { Ctx } from '../app'
import { h, table } from '../dom'
import { leagueAvatar, withEmblem } from '../emblem'
import { act } from '../talk-panel'
import { contractLine, faRows, formatDate, formatSalary, marketPosts, payrollRows, type MarketPost } from '../format'
import { post } from './inbox'

/** 에이전트의 평가는 해마다 한 번만 묻는다(다시 그릴 때마다 LLM을 부르지 않게). 범위와 대사가 어긋나지 않게 함께 둔다. */
let view: { key: string; range: string; line: Promise<string> } | null = null
const cell = (label: string, ...body: (Node | string)[]) => h('div', {}, h('dt', {}, label), h('dd', {}, ...body))

/** 규칙 문장은 위의 금액을 그대로 되풀이해서 버린다 */
async function quote(ctx: Ctx, w: World, est: { lo: number; hi: number }): Promise<string> {
  const [said, plain] = await Promise.all([createNpcDecisions(w, ctx.router).agentView(est), ruleDecisions.agentView(est)])
  return said.line === plain.line ? '' : said.line
}

function agentView(ctx: Ctx): HTMLElement {
  const w = ctx.world!
  const key = `${w.seed}:${w.year}:${w.me.playerId}:${w.me.agent.name}:${ctx.settings.enabled}`
  if (view?.key !== key) {
    const est = marketEstimate(w)
    view = { key, range: `${formatSalary(est.lo)} ~ ${formatSalary(est.hi)}`, line: ctx.settings.enabled ? quote(ctx, w, est) : Promise.resolve('') }
  }
  const line = h('p', { className: 'note' }, ctx.settings.enabled ? '에이전트의 의견을 듣는 중…' : null)
  view.line.then(t => { line.textContent = t ? `"${t}"` : '' }, () => { line.textContent = ''; view = null })
  return cell('예상 시장 연봉', view.range, line)
}

function mine(ctx: Ctx): HTMLElement {
  const w = ctx.world!, me = w.me
  return h('div', {},
    h('dl', { className: 'summary' },
      cell('현재 계약', isFreeAgent(w) ? 'FA (새 계약이 필요합니다)' : contractLine(w, me.playerId)),
      cell('누적 수입(수수료 제외)', formatSalary(me.earningsK)),
      me.payments.length ? cell('앞으로 받을 돈(계약금·유예분, 수수료 떼기 전)', formatSalary(me.payments.reduce((n, p) => n + p.amountK, 0))) : null,
      cell('에이전트', `${me.agent.name} (수수료 ${me.agent.feePct}%)`),
      me.retired ? null : agentView(ctx)),
    !me.retired && w.phase === 'season' ? h('button', { disabled: ctx.ui.busy, onclick: () => act(ctx, () => { const r = requestExtension(w); return r.ok ? '구단이 연장 협상에 응했습니다. 하루 화면에서 협상하세요.' : r.reason ?? '요청할 수 없습니다' }) }, '연장 요청') : null)
}

/** 비시즌의 1~3월 주는 해가 넘어간 것으로 적는다 */
function when(n: MarketPost): string {
  if (n.week === undefined) return `${n.year}년 ${formatDate(n.dayIndex)}`
  const date = weekDate(n.week)
  return `${parseInt(date) < 4 ? n.year + 1 : n.year}년 ${date}`
}

const TABS = [['mine', '내 계약'], ['news', '이적 소식'], ['fa', 'FA 시장'], ['payroll', '구단 연봉']] as const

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
    tab === 'mine' ? mine(ctx) : tab === 'news' ? news() : tab === 'fa' ? fa() : payroll())
}
