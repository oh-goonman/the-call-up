import { h, table } from './dom'

export type CalDay = {
  month: number; dom: number; home?: boolean; today?: boolean
  name?: string; result?: string; note?: string
  head: string[]; cells: (string | Node)[] // 날짜를 눌렀을 때 아래에 나오는 표
  label: string
}

/** 월요일부터 시작하는 달력에서 1일 앞의 빈칸 수 */
export const leadingBlanks = (year: number, month: number): number => (new Date(Date.UTC(year, month - 1, 1)).getUTCDay() + 6) % 7

/** 한 달 달력과 고른 날짜의 상세. days에 없는 날은 날짜만 적는다. */
export function calendar(year: number, month: number, months: number[], pick: (month: number) => void, days: CalDay[]): HTMLElement[] {
  const byDom = new Map(days.map(d => [d.dom, d]))
  const first = days.find(d => d.today) ?? days.filter(d => d.result).at(-1) ?? days.find(d => d.name) ?? days[0]
  const detail = h('div', { className: 'detail' })
  const cells = new Map<number, HTMLElement>()
  const show = (d: CalDay) => {
    cells.forEach((el, dom) => el.setAttribute('aria-pressed', String(dom === d.dom)))
    detail.replaceChildren(h('h3', {}, d.label), table(d.head, [d.cells]))
  }
  const grid = h('div', { className: 'cal' },
    ...'월화수목금토일'.split('').map(w => h('div', { className: 'h' }, w)),
    ...Array.from({ length: leadingBlanks(year, month) }, () => h('div', {})),
    ...Array.from({ length: new Date(Date.UTC(year, month, 0)).getUTCDate() }, (_, i) => {
      const dom = i + 1, d = byDom.get(dom)
      if (!d) return h('div', {}, h('small', {}, String(dom)))
      const el = h('button', { type: 'button', className: `cday${d.home ? ' home' : ''}${d.today ? ' today' : ''}`, onclick: () => show(d) },
        h('small', {}, String(dom)),
        d.name ? h('b', {}, d.name) : null,
        d.result ? h('span', { className: d.result.startsWith('승') ? 'w' : d.result.startsWith('패') ? 'x' : '' }, d.result) : null,
        d.note ? h('i', {}, d.note) : null)
      cells.set(dom, el)
      return el
    }),
    ...Array.from({ length: (7 - (leadingBlanks(year, month) + new Date(Date.UTC(year, month, 0)).getUTCDate()) % 7) % 7 }, () => h('div', {})))
  if (first) show(first)
  const at = months.indexOf(month)
  const step = (by: number, label: string, text: string) => h('button', { type: 'button', 'aria-label': label, disabled: months[at + by] === undefined, onclick: () => pick(months[at + by]) }, text)
  return [
    h('div', { className: 'calbar' }, step(-1, '이전 달', '◀'), h('b', {}, `${year}년 ${month}월`), step(1, '다음 달', '▶'), h('span', {}, '색칠한 칸 = 홈 · @ = 원정 · 테두리 = 오늘')),
    grid, detail,
  ]
}
