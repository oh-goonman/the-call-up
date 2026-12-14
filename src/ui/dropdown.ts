import { h } from './dom'

export type Choice = { value: string; label: string; desc?: string }

/** 설명이 있는 선택 목록. <details>라서 버튼처럼 Tab·Enter로 열고 고른다. Esc나 바깥을 누르면 닫힌다 */
export function dropdown(name: string, choices: Choice[], value: string, on: (v: string) => void): HTMLElement {
  const summary = h('summary', { 'aria-label': name })
  const show = (v: string) => { summary.textContent = choices.find(c => c.value === v)?.label ?? '선택하세요' }
  const items = choices.map(c => h('button', {
    type: 'button', 'aria-pressed': String(c.value === value), 'data-value': c.value,
    onmousedown: (e: Event) => e.preventDefault(), // 누르는 순간 초점이 빠져 목록이 먼저 닫히지 않게
    onclick: () => {
      box.removeAttribute('open'); summary.focus(); show(c.value)
      for (const b of items) b.setAttribute('aria-pressed', String(b.dataset.value === c.value))
      on(c.value)
    },
  }, h('strong', {}, c.label), c.desc ? h('small', {}, c.desc) : null))
  const box = h('details', {
    className: 'dd',
    onkeydown: (e: KeyboardEvent) => { if (e.key === 'Escape') { box.removeAttribute('open'); summary.focus() } },
    onfocusout: (e: FocusEvent) => { if (!box.contains(e.relatedTarget as Node | null)) box.removeAttribute('open') },
  }, summary, h('div', { className: 'menu' }, ...items))
  show(value)
  return box
}
