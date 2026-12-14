import { h } from './dom'

export type Choice = { value: string; label: string; desc?: string }

/** <details>라서 버튼처럼 Tab·Enter로 열고 고른다. 화살표로 옮기고, Esc나 바깥을 누르면 닫힌다 */
export function dropdown(name: string, choices: Choice[], value: string, on: (v: string) => void, disabled = false): HTMLElement {
  // 글자를 모두 겹쳐 두고 고른 것만 보여, 무엇을 골라도 너비가 그대로다
  const labels = choices.map(c => h('span', {}, c.label))
  const unset = choices.some(c => c.value === value) ? null : h('span', {}, '선택하세요')
  const summary = h('summary', { tabindex: disabled ? '-1' : undefined, 'aria-disabled': disabled ? 'true' : undefined }, ...labels, unset)
  const show = (v: string) => {
    const at = choices.findIndex(c => c.value === v)
    labels.forEach((s, n) => s.classList.toggle('on', n === at))
    unset?.classList.toggle('on', at < 0)
    summary.setAttribute('aria-label', `${name}: ${choices[at]?.label ?? '선택하세요'}`)
  }
  const items: HTMLElement[] = choices.map(c => h('button', {
    type: 'button', 'aria-pressed': String(c.value === value), 'data-value': c.value,
    // Safari는 누른 버튼에 초점을 주지 않아 focusout이 먼저 닫아 버린다
    onmousedown: (e: Event) => e.preventDefault(),
    onclick: () => {
      close(); summary.focus()
      if (c.value === value) return
      value = c.value
      show(value)
      for (const b of items) b.setAttribute('aria-pressed', String(b.dataset.value === value))
      on(value)
    },
  }, h('strong', {}, c.label), c.desc ? h('small', {}, c.desc) : null))
  // tabindex가 있어야 목록의 스크롤 막대를 눌러도 초점이 안에 남는다
  const menu = h('div', { className: 'menu', tabindex: '-1' }, ...items)
  const box = h('details', { className: disabled ? 'dd off' : 'dd',
    ontoggle: () => {
      if (!(box as HTMLDetailsElement).open) return
      menu.style.left = menu.style.right = ''
      if (menu.getBoundingClientRect().right > document.documentElement.clientWidth - 4) { menu.style.left = 'auto'; menu.style.right = '0' }
      const picked = items.find(b => b.dataset.value === value)
      if (picked) menu.scrollTop = picked.offsetTop - (menu.clientHeight - picked.offsetHeight) / 2
    },
    onkeydown: (e: KeyboardEvent) => {
      if (e.key === 'Escape') { close(); summary.focus(); return }
      const now = items.indexOf(e.target as HTMLElement), from = now < 0 ? choices.findIndex(c => c.value === value) : now
      const to = { ArrowDown: now < 0 ? Math.max(from, 0) : from + 1, ArrowUp: now < 0 ? Math.max(from, 0) : from - 1, Home: 0, End: items.length - 1 }[e.key]
      if (to === undefined || disabled) return
      e.preventDefault()
      box.setAttribute('open', '')
      items[Math.min(Math.max(to, 0), items.length - 1)]?.focus()
    },
    onfocusout: (e: FocusEvent) => { if (!box.contains(e.relatedTarget as Node | null)) close() },
  }, summary, menu)
  const close = () => box.removeAttribute('open')
  show(value)
  return box
}
