import { h } from './dom'

/** 화면은 다시 그릴 때마다 새로 만들어지므로, 모양이 이어서 바뀌도록 표시는 body에 하나만 둔다 */
let box: HTMLElement | undefined
let timer: ReturnType<typeof setTimeout> | undefined

function el(): HTMLElement {
  if (box) return box
  box = h('div', { className: 'progress', role: 'status' })
  box.innerHTML = '<div class="spinner"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" pathLength="100"/><path d="M7.5 12.5l3 3 6-6.5" pathLength="100"/></svg></div><span class="sr"></span>'
  document.body.append(box)
  void box.offsetWidth // 처음에도 서서히 나타나게, 숨은 모습을 먼저 계산시킨다
  return box
}

/** 표시가 떠 있는 동안에는 마우스(배경이 가린다)뿐 아니라 키보드로도 누를 수 없게 화면을 잠근다 */
const lock = (on: boolean) => {
  const app = document.getElementById('app')
  if (app) app.inert = on
}

const set = (state: 'busy' | 'done', label: string) => {
  lock(true) // 완료 체크가 보이는 동안도 로딩으로 보이므로 사라질 때 함께 푼다
  const b = el()
  b.className = `progress on ${state}`
  b.querySelector('.sr')!.textContent = label
}

export function progressStart(): void {
  clearTimeout(timer)
  set('busy', '진행 중')
}

/** 상태 모양은 둔 채 서서히 사라지게 한다 */
const hide = () => { lock(false); el().classList.remove('on') }

/** 성공하면 원이 닫히며 체크로 바뀌었다가 사라진다. 실패하면 바로 숨긴다(오류 문구가 따로 나온다) */
export function progressDone(ok: boolean): void {
  if (!ok) { hide(); return }
  set('done', '완료')
  timer = setTimeout(hide, 600) // 화면 가운데를 가리므로 체크가 그려질 만큼만
}
