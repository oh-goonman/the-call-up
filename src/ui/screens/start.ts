import { fromJson, hasSave, loadWorld, SAVE_KEY, SAVE_MESSAGES } from '../../save'
import type { Ctx } from '../app'
import { ask } from '../ask'
import { h } from '../dom'
import { emblem, nationEmblem } from '../emblem'
import { saveSummary } from '../format'
import { introNav } from '../shell'

/** 저장은 압축돼 있어 읽는 데 시간이 걸린다. 빈 칸을 먼저 놓고 채운다. */
function savedInfo(ctx: Ctx): HTMLElement {
  const box = h('section', {})
  // 깨진 저장도 지울 수 있어야 한다. 메모리의 게임도 버려야 자동 저장이 되살리지 않는다
  const remove = () => h('div', { className: 'row' }, h('button', { className: 'danger', onclick: async () => {
    if (!await ask('저장된 게임을 삭제할까요? 되돌릴 수 없습니다.', '삭제')) return
    ctx.store.removeItem(SAVE_KEY); ctx.setWorld(null); ctx.refresh()
  } }, '저장 삭제'))
  void loadWorld(ctx.store).then(r => {
    if (!r) return
    if (!r.ok) return box.append(h('p', { className: 'note' }, SAVE_MESSAGES[r.reason]), remove())
    const s = saveSummary(r.world)
    const row = (label: string, ...body: (Node | string)[]) => h('tr', {}, h('td', {}, label), h('td', {}, ...body))
    box.append(h('h3', {}, '저장된 게임'), h('table', {}, h('tbody', {}, row('선수', s.player),
      row('소속', ...(s.nation ? [nationEmblem(s.nation)] : r.world.me.retired || r.world.me.freeAgent ? [] : [emblem(s.teamId)]), s.team), row('시점', s.when))), remove())
  })
  return box
}

/** 저장 파일을 골라 게임을 되살리는 숨은 입력 칸 */
export const savePicker = (ctx: Ctx): HTMLElement =>
  h('input', { type: 'file', accept: '.json,application/json', hidden: true,
    onchange: async (e: Event) => {
      const file = (e.target as HTMLInputElement).files?.[0]
      if (!file) return
      const r = fromJson(await file.text())
      if (!r.ok) return ctx.say(SAVE_MESSAGES[r.reason])
      ctx.setWorld(r.world); ctx.go('day')
    } })

export function renderStart(ctx: Ctx): HTMLElement[] {
  const pick = savePicker(ctx)
  return [introNav(
      h('button', { className: 'tab', onclick: () => ctx.go('onboard') }, '새 게임'),
      h('button', { className: 'tab', disabled: !hasSave(ctx.store), onclick: async () => {
        const r = await loadWorld(ctx.store)
        if (!r) return ctx.say('저장된 게임이 없습니다')
        if (!r.ok) return ctx.say(SAVE_MESSAGES[r.reason])
        ctx.setWorld(r.world); ctx.go('day')
      } }, '이어하기'),
      h('button', { className: 'tab', onclick: () => pick.click() }, '파일 불러오기'), pick,
      h('button', { className: 'tab', onclick: () => ctx.go('settings') }, '설정')),
    h('main', { className: 'intro' }, h('p', {}, '선수 한 명으로 입단부터 은퇴까지, 하루씩 시즌을 보냅니다.'), savedInfo(ctx))]
}
