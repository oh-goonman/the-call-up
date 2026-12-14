import { changeAgent } from '../../career/career'
import type { MyState } from '../../career/world'
import type { Ctx } from '../app'
import { h, table } from '../dom'
import { dropdown } from '../dropdown'
import { agentRows, STRATEGY_KO, talkRows } from '../format'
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
    talk.state === 'open' || talk.state === 'final' ? h('button', { className: 'secondary', disabled: ctx.ui.busy, onclick: () => { ctx.ui.contract = `talk:${talk.teamId}`; ctx.go('day') } }, '하루 화면에서 보기') : null)] : [])
  return h('div', {}, h('h3', {}, '협상 위임 현황'), ...(list.length ? list : [h('p', {}, '맡긴 협상이 없습니다')]))
}

function changePanel(ctx: Ctx): HTMLElement {
  const w = ctx.world!
  const open = !w.me.retired && w.phase === 'offseason'
  const change = async (n: 0 | 1 | 2) => {
    let msg = ''
    await ctx.run(async () => { const r = changeAgent(w, n); msg = r.ok ? '에이전트를 바꿨습니다.' : r.reason! })
    if (msg) ctx.say(msg)
  }
  return h('div', {},
    h('h3', {}, '에이전트 교체'),
    table(['이름', '실력', '수수료', ''], agentRows(w).map(a => [a.name, a.skill, `${a.feePct}%`,
      a.current ? '현재' : h('button', { disabled: ctx.ui.busy || !open, 'aria-label': `${a.name} 에이전트로 바꾸기`, onclick: () => change(a.index) }, '바꾸기')])),
    open ? null : h('p', { className: 'note' }, '비시즌에만 바꿀 수 있습니다'))
}

export function renderAgent(ctx: Ctx): HTMLElement {
  return h('main', {},
    h('h2', {}, '에이전트'),
    h('div', { className: 'cols three' }, strategyPanel(ctx), delegatedPanel(ctx), changePanel(ctx)))
}
