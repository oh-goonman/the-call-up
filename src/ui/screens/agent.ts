import { agentPerks } from '../../career/agents'
import type { MyState } from '../../career/world'
import type { Ctx } from '../app'
import { h, table } from '../dom'
import { dropdown } from '../dropdown'
import { agentLines, nextAgentLine, STRATEGY_KO, talkRows } from '../format'
import { historyList } from '../talk-panel'

function strategyPanel(ctx: Ctx): HTMLElement {
  const me = ctx.world!.me
  return h('div', {},
    h('h3', {}, '계약 방침'),
    dropdown('계약 방침', Object.entries(STRATEGY_KO).map(([value, label]) => ({ value, label })), me.strategy ?? '', s => {
      const v = s as NonNullable<MyState['strategy']> | ''
      void ctx.run(async () => { if (v) me.strategy = v; else delete me.strategy })
    }, ctx.ui.busy || me.retired),
    h('p', { className: 'note' }, '연장 계약 노리기: 자격이 되면 정규시즌 중에 에이전트가 연장을 요청합니다. FA까지 가기: 비시즌의 구단 연장 제안을 받지 않습니다.'))
}

function delegatedPanel(ctx: Ctx): HTMLElement {
  const w = ctx.world!, rows = talkRows(w)
  const list = w.me.talks.flatMap((talk, n) => talk.delegated ? [h('section', { className: 'offer' },
    h('h4', {}, `${rows[n].team} · ${rows[n].kind}`),
    h('p', {}, `구단 제시: ${rows[n].terms} · ${rows[n].state}`, talk.state === 'open' || talk.state === 'final' ? ` · ${rows[n].deadline}` : ''),
    historyList(talk),
    talk.state === 'open' || talk.state === 'final' ? h('button', { className: 'secondary', disabled: ctx.ui.busy,
      onclick: () => { ctx.ui.contract = `talk:${talk.teamId}`; ctx.go('day') } }, '하루 화면에서 보기') : null)] : [])
  return h('div', {}, h('h3', {}, '협상 위임 현황'), ...(list.length ? list : [h('p', {}, '맡긴 협상이 없습니다')]))
}

function perksPanel(ctx: Ctx): HTMLElement {
  const w = ctx.world!, a = w.me.agent
  return h('div', {},
    h('h3', {}, '담당 에이전트'),
    h('p', {}, `${a.name} · ${agentPerks(w).title} · 수수료 ${a.feePct}%`),
    table(['받는 효과', ''], agentLines(a.tier)),
    h('p', { className: 'note' }, nextAgentLine(a.tier)))
}

export function renderAgent(ctx: Ctx): HTMLElement {
  return h('main', {},
    h('h2', {}, '에이전트'),
    h('div', { className: 'cols three' }, strategyPanel(ctx), delegatedPanel(ctx), perksPanel(ctx)))
}
