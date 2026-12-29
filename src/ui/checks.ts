import { markOf, splitChecks, type Mark } from '../career/checks'
import { h } from './dom'

const TONE: Record<Mark, string> = { '✓': 'up', '✕': 'down', '·': 'even' }

/** 통보 본문: 표식이 있는 줄은 목록으로, 나머지는 문장 그대로 */
export function checkedBody(text: string, inline: (line: string) => (Node | string)[] = line => [line]): (Node | string)[] {
  const out: (Node | string)[] = []
  let list: HTMLElement | null = null
  for (const line of splitChecks(text).split('\n')) {
    const mark = markOf(line)
    if (mark) {
      if (!list) out.push(list = h('ul', { className: 'checks' }))
      list.append(h('li', { className: TONE[mark] }, h('b', {}, mark), h('span', {}, ...inline(line.slice(2)))))
    } else {
      // 목록 뒤의 문장은 따로 한 줄로 둔다
      out.push(...(list ? [h('div', {}, ...inline(line))] : out.length ? ['\n', ...inline(line)] : inline(line)))
      list = null
    }
  }
  return out
}
