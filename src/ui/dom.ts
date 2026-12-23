/** 작은 DOM 도우미. on* 속성은 이벤트, className은 class, 그 밖은 프로퍼티(없으면 속성). */
export function h(tag: string, props: Record<string, unknown> = {}, ...children: (Node | string | null | undefined | false)[]): HTMLElement {
  const el = document.createElement(tag)
  let value: unknown
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v as EventListener)
    else if (k === 'className') el.className = String(v)
    else if (k === 'value') value = v // select는 option이 붙은 뒤에 값을 정해야 한다
    else if (k in el) (el as unknown as Record<string, unknown>)[k] = v
    else el.setAttribute(k, String(v))
  }
  el.append(...children.filter((c): c is Node | string => c !== null && c !== undefined && c !== false))
  if (value !== undefined) (el as HTMLInputElement).value = String(value)
  return el
}

/** 정의 목록(dl)의 한 항목 */
export const cell = (label: string, ...body: (Node | string)[]) => h('div', {}, h('dt', {}, label), h('dd', {}, ...body))

// 좁은 화면에서는 표만 옆으로 밀 수 있게 감싼다
export const table = (head: (string | Node)[], rows: (string | number | Node)[][]): HTMLElement =>
  h('div', { className: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, ...head.map(t => h('th', {}, t)))),
    h('tbody', {}, ...rows.map(r => h('tr', {}, ...r.map(c => h('td', {}, c instanceof Node ? c : String(c))))))))

/** 이름 칸과 내용 칸 두 줄짜리 표의 한 행 */
export const kvRow = (label: string, ...body: (Node | string)[]): HTMLElement => h('tr', {}, h('td', {}, label), h('td', {}, ...body))
