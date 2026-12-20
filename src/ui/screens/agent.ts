import { agentPerks, marketEstimate } from '../../career/agents'
import { isFreeAgent, requestExtension } from '../../career/my-contract'
import type { MyState } from '../../career/world'
import type { Ctx } from '../app'
import { h, table } from '../dom'
import { agentLines, contractLine, formatSalary, nextAgentLine, STRATEGY_KO, talkRows } from '../format'
import { tabbed } from '../shell'
import { act, historyList } from '../talk-panel'

const STRATEGY_NOTE: Record<keyof typeof STRATEGY_KO, string> = {
  '': '', extend: '자격이 되면 정규시즌 중에 에이전트가 연장을 요청합니다', market: '비시즌의 구단 연장 제안을 받지 않습니다',
}

function contractPanel(ctx: Ctx): (HTMLElement | null)[] {
  const w = ctx.world!, me = w.me
  const est = me.retired ? null : marketEstimate(w)
  return [
    h('h3', {}, '내 계약'),
    table(['항목', '내용'], [
      ['현재 계약', isFreeAgent(w) ? 'FA (새 계약이 필요합니다)' : contractLine(w, me.playerId)],
      ['누적 수입(수수료 제외)', formatSalary(me.earningsK)],
      ...me.payments.length ? [['앞으로 받을 돈(계약금·유예분, 수수료 떼기 전)', formatSalary(me.payments.reduce((n, p) => n + p.amountK, 0))]] : [],
      ['에이전트', `${me.agent.name} (수수료 ${me.agent.feePct}%)`],
      ...est ? [['예상 시장 연봉', `${formatSalary(est.lo)} ~ ${formatSalary(est.hi)}`]] : [],
    ]),
    !me.retired && w.phase === 'season' ? h('button', { disabled: ctx.ui.busy, onclick: () => act(ctx,
      () => { const r = requestExtension(w); return r.ok ? '구단이 연장 협상에 응했습니다. 하루 화면에서 협상하세요.' : r.reason ?? '요청할 수 없습니다' }) }, '연장 요청') : null,
  ]
}

function strategyPanel(ctx: Ctx): HTMLElement[] {
  const me = ctx.world!.me
  return [
    h('h3', {}, '계약 방침'),
    h('div', { className: 'choices', role: 'radiogroup', 'aria-label': '계약 방침' }, ...(Object.keys(STRATEGY_KO) as (keyof typeof STRATEGY_KO)[]).map(v =>
      h('label', {}, h('input', { type: 'radio', name: 'strategy', checked: (me.strategy ?? '') === v, disabled: ctx.ui.busy || me.retired, onchange: () => {
        void ctx.run(async () => { if (v) me.strategy = v as NonNullable<MyState['strategy']>; else delete me.strategy })
      } }), h('b', {}, STRATEGY_KO[v]), h('span', {}, STRATEGY_NOTE[v])))),
  ]
}

function delegatedPanel(ctx: Ctx): HTMLElement[] {
  const w = ctx.world!, rows = talkRows(w)
  const list = w.me.talks.flatMap((talk, n) => talk.delegated ? [h('section', { className: 'offer' },
    h('h4', {}, `${rows[n].team} · ${rows[n].kind}`),
    h('p', {}, `구단 제시: ${rows[n].terms} · ${rows[n].state}`, talk.state === 'open' || talk.state === 'final' ? ` · ${rows[n].deadline}` : ''),
    historyList(talk),
    talk.state === 'open' || talk.state === 'final' ? h('button', { className: 'secondary', disabled: ctx.ui.busy,
      onclick: () => { ctx.ui.contract = `talk:${talk.teamId}`; ctx.go('day') } }, '하루 화면에서 보기') : null)] : [])
  return [h('h3', {}, '협상 위임 현황'), ...(list.length ? list : [h('p', {}, '맡긴 협상이 없습니다.')])]
}

function perksPanel(ctx: Ctx): HTMLElement[] {
  const w = ctx.world!, a = w.me.agent
  return [
    h('h3', {}, '담당 에이전트'), table(['항목', '내용'], [['이름', a.name], ['등급', agentPerks(w).title], ['수수료', `${a.feePct}%`]]),
    h('h3', {}, '받는 효과'), table(['항목', '내용'], agentLines(a.tier)),
    h('p', { className: 'note' }, nextAgentLine(a.tier)),
  ]
}

export function renderAgent(ctx: Ctx): HTMLElement {
  return tabbed('agent', null, h('div', { className: 'two' },
    h('div', {}, ...contractPanel(ctx), ...strategyPanel(ctx), ...delegatedPanel(ctx)),
    h('div', {}, ...perksPanel(ctx))))
}
