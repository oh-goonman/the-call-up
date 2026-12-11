import { fromJson, hasSave, loadWorld, SAVE_MESSAGES } from '../../save'
import type { Ctx } from '../app'
import { h } from '../dom'

export function renderStart(ctx: Ctx): HTMLElement {
  const pick = h('input', { type: 'file', accept: '.json,application/json', hidden: true,
    onchange: async (e: Event) => {
      const file = (e.target as HTMLInputElement).files?.[0]
      if (!file) return
      const r = fromJson(await file.text())
      if (!r.ok) return ctx.say(SAVE_MESSAGES[r.reason])
      ctx.setWorld(r.world); ctx.go('day')
    } })
  return h('main', {},
    h('h1', {}, '야구 커리어 게임'),
    h('p', {}, '선수 한 명으로 입단부터 은퇴까지, 하루씩 시즌을 보냅니다.'),
    h('div', { className: 'row' },
      h('button', { className: hasSave(ctx.store) ? '' : 'primary', onclick: () => ctx.go('create') }, '새 게임'),
      h('button', { className: hasSave(ctx.store) ? 'primary' : '', disabled: !hasSave(ctx.store), onclick: async () => {
        const r = await loadWorld(ctx.store)
        if (!r) return ctx.say('저장된 게임이 없습니다')
        if (!r.ok) return ctx.say(SAVE_MESSAGES[r.reason])
        ctx.setWorld(r.world); ctx.go('day')
      } }, '이어하기'),
      h('button', { onclick: () => pick.click() }, '파일 불러오기'), pick,
      h('button', { onclick: () => ctx.go('settings') }, '설정')))
}
