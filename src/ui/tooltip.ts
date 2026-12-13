import { h } from './dom'

// data-tip이 있는 요소의 말풍선. 표의 스크롤 영역에 잘리지 않게 body에 하나만 둔다
let box: HTMLElement | undefined, owner: Element | undefined

export function hideTip(): void {
  if (box) box.hidden = true
  owner?.removeAttribute('aria-describedby')
  owner = undefined
}

function showTip(target: Element): void {
  if (!box) { box = h('div', { id: 'tip', className: 'tip', role: 'tooltip' }); document.body.append(box) }
  hideTip()
  owner = target
  target.setAttribute('aria-describedby', 'tip')
  box.textContent = target.getAttribute('data-tip')
  box.hidden = false
  // 가운데 위에 띄우되 화면 밖으로 나가지 않게, 위에 자리가 없으면 아래에
  const at = target.getBoundingClientRect(), { offsetWidth: w, offsetHeight: ht } = box
  box.style.left = `${Math.max(8, Math.min(at.left + at.width / 2 - w / 2, document.documentElement.clientWidth - w - 8))}px`
  box.style.top = `${at.top - ht - 8 >= 8 ? at.top - ht - 8 : at.bottom + 8}px`
}

/** 마우스는 올리면, 터치·키보드는 누르거나 초점을 주면 뜬다 */
export function installTips(): void {
  const tipped = (e: Event) => (e.target as Element).closest?.('[data-tip]')
  document.addEventListener('pointerover', e => { const t = tipped(e); if (t && e.pointerType === 'mouse') showTip(t) })
  document.addEventListener('pointerout', e => { if (e.pointerType === 'mouse' && tipped(e)) hideTip() })
  document.addEventListener('focusin', e => { const t = tipped(e); if (t) showTip(t) })
  document.addEventListener('focusout', e => { if (tipped(e)) hideTip() })
  document.addEventListener('keydown', e => { if (e.key === 'Escape') hideTip() })
  document.addEventListener('scroll', hideTip, true)
}
