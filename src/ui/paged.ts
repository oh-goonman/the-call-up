import { h, table } from './dom'

/**
 * 분석 화면의 쪽 나누기.
 * - pagedTable: 행이 많은 표를 size행씩 나눠 '이전 · n/m쪽 · 다음'으로 넘긴다. 화면을 다시 그려도 보던 쪽을 기억하고, 자료가 바뀌면 첫 쪽으로 돌아간다.
 * - sectionPages: 한 탭에 세로로 쌓인 구역을 쪽으로 나눠 한 번에 하나만 보여 준다.
 * 쪽 넘김은 그 자리만 다시 그린다(화면 전체를 다시 그리지 않는다).
 */
const PAGE = new Map<string, { page: number; sig: string }>()
const SECTION = new Map<string, string>()

const cellText = (c: string | number | Node): string => (c instanceof Node ? c.textContent ?? '' : String(c))

export function pagedTable(key: string, head: (string | Node)[], rows: (string | number | Node)[][], size = 10): HTMLElement {
  if (rows.length <= size) return table(head, rows)
  // 행 수와 첫·끝 행이 같으면 같은 자료로 본다
  const sig = `${rows.length}|${rows[0].map(cellText).join('·')}|${rows[rows.length - 1].map(cellText).join('·')}`
  let st = PAGE.get(key)
  if (!st || st.sig !== sig) PAGE.set(key, st = { page: 0, sig })
  const pages = Math.ceil(rows.length / size), wrap = h('div', { className: 'paged' })
  const render = () => {
    const p = st!.page, btn = (label: string, to: number, off: boolean) =>
      h('button', { type: 'button', disabled: off, 'aria-label': `${label} 쪽`, onclick: () => { st!.page = to; render() } }, label)
    wrap.replaceChildren(table(head, rows.slice(p * size, (p + 1) * size)),
      h('div', { className: 'pager' }, btn('이전', p - 1, p === 0), h('span', {}, `${p + 1} / ${pages}쪽 · 전체 ${rows.length}행`), btn('다음', p + 1, p >= pages - 1)))
  }
  render()
  return wrap
}

export type Section = [id: string, label: string, body: () => (HTMLElement | null)[]]
export function sectionPages(key: string, sections: Section[]): HTMLElement[] {
  const list = sections.filter(s => s)
  if (list.length <= 1) return (list[0]?.[2]() ?? []).filter((x): x is HTMLElement => !!x)
  let cur = SECTION.get(key)
  if (!list.some(s => s[0] === cur)) cur = list[0][0]
  const wrap = h('div', { className: 'sections' })
  const render = () => {
    const sel = list.find(s => s[0] === cur)!
    wrap.replaceChildren(
      h('div', { className: 'tabs section-tabs', role: 'tablist' }, ...list.map(([id, label]) => h('button', { type: 'button', role: 'tab', 'aria-pressed': String(id === cur), onclick: () => { cur = id; SECTION.set(key, id); render() } }, label))),
      ...sel[2]().filter((x): x is HTMLElement => !!x))
  }
  render()
  return [wrap]
}
