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

/** 관리자 모드 비밀번호와 시험 선수를 묻는다. 취소하면 null */
export function askAdmin(): Promise<{ password: string; kind: 'hitter' | 'pitcher' } | null> {
  return new Promise(resolve => {
    const input = h('input', { type: 'password', autocomplete: 'off', 'aria-label': '비밀번호' }) as HTMLInputElement
    const done = (kind: string) => box.close(kind)
    const box = h('dialog', { className: 'ask', 'aria-label': '관리자 모드', onclose: () => {
      const kind = box.returnValue
      resolve(kind === 'hitter' || kind === 'pitcher' ? { password: input.value, kind } : null); box.remove()
    } },
      h('p', {}, '관리자 모드 비밀번호'), input,
      h('div', { className: 'row' },
        h('button', { type: 'button', onclick: () => box.close() }, '취소'),
        h('button', { type: 'button', onclick: () => done('hitter') }, '타자로 들어가기'),
        h('button', { type: 'button', onclick: () => done('pitcher') }, '투수로 들어가기'))) as HTMLDialogElement
    document.body.append(box)
    box.showModal()
  })
}
