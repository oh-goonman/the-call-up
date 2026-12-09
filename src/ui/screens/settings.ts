import { fromJson, saveWorld, SAVE_MESSAGES, toJson } from '../../save'
import type { Ctx } from '../app'
import { h } from '../dom'

export function renderSettings(ctx: Ctx): HTMLElement {
  const w = ctx.world!
  const pick = h('input', { type: 'file', accept: '.json,application/json', hidden: true,
    onchange: async (e: Event) => {
      const file = (e.target as HTMLInputElement).files?.[0]
      if (!file) return
      const r = fromJson(await file.text())
      if (!r.ok) return ctx.say(SAVE_MESSAGES[r.reason])
      ctx.setWorld(r.world); ctx.go('day')
    } })
  return h('main', {}, h('h2', {}, '설정'),
    h('div', { className: 'row' },
      h('button', { onclick: async () => { try { await saveWorld(ctx.store, w); ctx.say('저장했습니다') } catch (e) { ctx.say(e instanceof Error ? e.message : '저장하지 못했습니다') } } }, '지금 저장'),
      h('button', { id: 'export', onclick: () => {
        const url = URL.createObjectURL(new Blob([toJson(w)], { type: 'application/json' }))
        const a = h('a', { href: url, download: `baseball-career-${w.year}.json` })
        document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 10_000) // 바로 해제하면 일부 브라우저에서 다운로드가 취소된다
      } }, '파일로 내보내기'),
      h('button', { onclick: () => pick.click() }, '파일 불러오기'), pick,
      h('button', { onclick: () => ctx.go('start') }, '처음 화면으로')),
    h('p', {}, 'LLM 설정은 다음 계획에서 추가됩니다.'))
}
