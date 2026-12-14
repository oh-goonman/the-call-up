import { h } from './dom'

/** 브라우저 confirm 대신 쓰는 확인 창. Esc와 취소는 false */
export function ask(message: string, yes: string): Promise<boolean> {
  return new Promise(resolve => {
    const box = h('dialog', { className: 'ask', 'aria-label': message, onclose: () => { resolve(box.returnValue === 'yes'); box.remove() } },
      h('p', {}, message),
      h('div', { className: 'row' },
        h('button', { type: 'button', onclick: () => box.close() }, '취소'),
        h('button', { type: 'button', className: 'danger', onclick: () => box.close('yes') }, yes))) as HTMLDialogElement
    document.body.append(box)
    box.showModal()
  })
}
