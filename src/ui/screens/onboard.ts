import type { Ctx } from '../app'
import { h } from '../dom'
import { guideSections } from '../guide'
import { introNav, navStep } from '../shell'
import { guideVisual } from '../visual'

let page = 0

/** 새 게임을 누르면 먼저 나오는, 한 쪽씩 넘기며 읽는 소개. 끝내거나 건너뛰면 선수 만들기로 간다 */
export function renderOnboard(ctx: Ctx): HTMLElement[] {
  const pages = guideSections(), last = page >= pages.length - 1, s = pages[page]
  const leave = () => { page = 0; ctx.go('create') }
  return [introNav(navStep('게임 소개', true)), h('main', { className: 'intro onboard' },
    h('p', { className: 'note' }, `게임 소개 ${page + 1} / ${pages.length}`),
    h('h2', {}, s.title),
    h('div', { className: 'lines' }, ...s.lines.map(t => h('p', {}, t))),
    s.visual ? guideVisual(s.visual) : null,
    h('div', { className: 'row' },
      page > 0 ? h('button', { onclick: () => { page--; ctx.refresh() } }, '이전') : null,
      last ? h('button', { className: 'primary', onclick: leave }, '선수 만들기')
        : h('button', { className: 'primary', onclick: () => { page++; ctx.refresh() } }, '다음'),
      last ? null : h('button', { onclick: leave }, '건너뛰기')))]
}
