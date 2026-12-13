import { h } from './dom'

/** 화면은 다시 그릴 때마다 새로 만들어지므로, 모양이 이어서 바뀌도록 표시는 body에 하나만 둔다 */
let box: HTMLElement | undefined
let timer: ReturnType<typeof setTimeout> | undefined

function el(): HTMLElement {
  if (box) return box
  box = h('div', { className: 'progress', role: 'status', hidden: true })
  box.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" pathLength="100"/><path d="M7.5 12.5l3 3 6-6.5" pathLength="100"/></svg><span class="sr"></span>'
  document.body.append(box)
  return box
}

const set = (state: 'busy' | 'done', label: string) => {
  const b = el()
  b.hidden = false; b.className = `progress ${state}`
  b.querySelector('.sr')!.textContent = label
}

export function progressStart(): void {
  clearTimeout(timer)
  set('busy', '진행 중')
}

/** 성공하면 원이 닫히며 체크로 바뀌었다가 사라진다. 실패하면 바로 숨긴다(오류 문구가 따로 나온다) */
export function progressDone(ok: boolean): void {
  if (!ok) { el().hidden = true; return }
  set('done', '완료')
  timer = setTimeout(() => { el().hidden = true }, 900)
}
