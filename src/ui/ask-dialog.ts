import { asksFor, type Ask } from '../career/requests'
import { askNpc } from '../npc/request-line'
import { npcOf, ROLE_KO, type NpcRole } from '../npc/state'
import type { Ctx } from './app'
import { h } from './dom'
import { openDialog } from './modal'

/** 오늘 경기의 라인업에 영향을 주는 요청 */
const LINEUP_ASKS = ['mgr.start', 'mgr.role', 'mgr.slot', 'mgr.rotation', 'mgr.b2b', 'mgr.rest']

/** 사람에게 하는 요청 창. 목록에서 고르면 이 창 안에서 처리하고 대답을 보여 준다 */
export function openAsk(ctx: Ctx, role: NpcRole): void {
  const w = ctx.world!, name = `${ROLE_KO[role]} ${npcOf(w, role).name}`
  const body = h('div', {})
  const show = (...nodes: (Node | null)[]) => body.replaceChildren(h('h3', {}, `${name}에게 요청`), ...nodes.filter((n): n is Node => n !== null))
  const again = h('div', { className: 'row' }, h('button', { type: 'button', onclick: () => list() }, '다른 요청'))
  const row = (a: Ask) => h('li', {}, h('button', { type: 'button', className: a.why ? 'off' : '', 'aria-disabled': String(!!a.why), onclick: () => { if (!a.why) void pick(a) } },
    h('b', {}, a.label), a.why ? h('span', {}, a.why) : a.hint ? h('span', { className: 'hint' }, a.hint) : null))
  const list = () => show(h('ul', { className: 'asks-list' }, ...asksFor(w, role).map(row)))
  const pick = async (a: Ask) => {
    let relineup = false
    show(h('p', { className: 'note' }, '대답을 기다리는 중입니다…'))
    try {
      const r = await askNpc(w, ctx.router, a.id, a.arg)
      relineup = r.ok && LINEUP_ASKS.includes(a.id)
      show(h('p', { className: 'note' }, `요청: ${a.label}`), h('p', {}, `“${r.line}”`),
        h('p', { className: r.ok ? 'event' : 'event loss' }, `${r.ok ? '수락' : '거절'}${r.effect ? ` · ${r.effect}` : ''}`),
        r.opinions ? h('p', { className: 'note' }, `의견 — ${r.opinions}`) : null, again)
    } catch (e) {
      show(h('p', { className: 'event loss' }, e instanceof Error ? e.message : '요청을 처리하지 못했습니다'), again)
    }
    void ctx.afterRequest(relineup) // 저장하고 화면을 다시 그린다. 오늘 라인업이 걸린 요청이면 라인업도 다시 짠다
  }
  list()
  openDialog('news req', `${ROLE_KO[role]}에게 요청`, body)
}
