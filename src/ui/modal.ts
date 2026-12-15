import { h } from './dom'

/** 내용을 담은 창을 띄운다. Esc·닫기 버튼·바깥을 눌러 닫는다. */
export function openDialog(className: string, label: string, ...body: (Node | null | false)[]): HTMLDialogElement {
  const box = h('dialog', { className, 'aria-label': label, onclose: () => box.remove(), onclick: (e: Event) => { if (e.target === box) box.close() } },
    ...body, h('div', { className: 'row end' }, h('button', { type: 'button', onclick: () => box.close() }, '닫기'))) as HTMLDialogElement
  document.body.append(box)
  box.showModal()
  return box
}
