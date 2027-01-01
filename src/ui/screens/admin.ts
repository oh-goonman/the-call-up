import { ADMIN_EVENTS, adminClosed, adminWhy, type AdminEvent, type AdminGroup } from '../../career/admin'
import type { Ctx } from '../app'
import { h } from '../dom'
import { dropdown } from '../dropdown'
import { tabbed } from '../shell'
import { readUndo } from '../admin-undo'
import { ask } from '../ask'
import { editor } from './admin-editor'

const GROUPS: AdminGroup[] = ['로스터', '몸 상태', '대화', '계약', '대회']

export function renderAdmin(ctx: Ctx): HTMLElement {
  const w = ctx.world
  if (!w) return tabbed('admin', null, h('p', { className: 'note' }, '게임을 연 뒤에 쓸 수 있습니다.'))
  const ui = ctx.ui, force = !!ui.adminForce, picked = (ui.adminPicked ??= {})
  const closed = adminClosed(w)

  const row = (e: AdminEvent) => {
    const option = picked[e.id] ?? e.options?.[0][0] ?? '', why = adminWhy(w, e, force, option)
    return h('div', { className: 'row' },
      h('button', { disabled: ui.busy || !!why, onclick: () => ctx.admin(e.id, option) }, e.label),
      e.options && dropdown(`${e.label} 선택`, e.options.map(([value, label]) => ({ value, label })), option, v => { picked[e.id] = v; ctx.refresh() }),
      why && !closed ? h('span', { className: 'note' }, why) : null)
  }

  const undo = h('button', { disabled: true }, '되돌리기') as HTMLButtonElement
  void readUndo(ctx.store, w).then(u => {
    if (!u) return
    undo.textContent = `되돌리기: ${u.label} 전으로`
    undo.disabled = ui.busy
    undo.onclick = () => ctx.adminUndo()
  })

  return tabbed('admin', null,
    h('p', { className: 'note' }, '상황을 바로 만듭니다. 확률과 점검일은 건너뛰지만 시즌·비시즌 같은 때는 바꾸지 않습니다. 여기서 만든 값은 저장에 남습니다.'),
    closed ? h('p', { role: 'status' }, closed) : null,
    h('label', {}, h('input', { type: 'checkbox', checked: force, onchange: (e: Event) => { ui.adminForce = (e.target as HTMLInputElement).checked; ctx.refresh() } }), ' 조건 무시(필요한 값을 채워서 만듭니다)'),
    h('div', { className: 'row' }, undo,
      h('button', { disabled: ui.busy || !!closed || w.phase === 'offseason', onclick: () => ctx.adminSkip() }, '비시즌으로 건너뛰기'),
      h('button', { className: 'danger', disabled: ui.busy, onclick: async () => { if (await ask('시험 선수를 처음 상태로 되돌릴까요?', '되돌리기')) await ctx.adminReset() } }, '처음 상태로')),
    ui.adminLog?.length ? h('section', {}, h('h3', {}, '결과'), ...ui.adminLog.map(t => h('p', { className: 'note' }, t))) : null,
    h('div', { className: 'admin-cols' }, editor(ctx, !!closed),
      h('div', {}, ...GROUPS.flatMap(g => [h('h3', {}, g), ...ADMIN_EVENTS.filter(e => e.group === g).map(row)]))))
}
