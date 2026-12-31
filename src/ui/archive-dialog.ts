import type { World } from '../career/world'
import { archiveAt, archiveYears, type KeyValueStore } from '../save'
import { h } from './dom'
import { dropdown } from './dropdown'
import { openDialog } from './modal'
import { pagedTable } from './paged'
import { showPlayer } from './player-dialog'
import { keyStats } from './records'

/** 시즌을 골라 은퇴·방출 선수까지 이름으로 찾는다. 검색과 쪽 넘김은 선택한 해 안에서 처리한다. */
export function openArchive(w: World, store: KeyValueStore): void {
  const root = h('div', {}, '기록을 읽고 있습니다.'), body = h('div', {})
  let selected = 0
  const error = () => body.replaceChildren('해당 시즌을 읽지 못했습니다.')
  const load = async (year: number) => {
    selected = year
    body.replaceChildren('기록을 읽고 있습니다.')
    const a = await archiveAt(store, w, year)
    if (selected !== year) return
    const ids = Object.keys(a.lines).sort((x, y) => a.players[x].name.localeCompare(a.players[y].name))
    const result = h('div', {})
    const search = (q: string) => {
      const rows = ids.filter(id => a.players[id].name.toLowerCase().includes(q.trim().toLowerCase())).flatMap(id => {
        const p = a.players[id]
        return a.lines[id].filter(r => r.stat.g).map(({ level, stat }) => [
          h('button', { className: 'link', onclick: () => showPlayer(w, id, store) }, p.name),
          p.position, p.age, level, stat.g, keyStats(stat, p.position === 'P').join(' · ')])
      })
      result.replaceChildren(rows.length ? pagedTable('archive', ['선수', '포지션', '나이', '레벨', '경기', '주요 성적'], rows) : '일치하는 기록이 없습니다.')
    }
    body.replaceChildren(h('input', { type: 'search', placeholder: '선수 이름', 'aria-label': '선수 이름', oninput: (e: Event) => search((e.target as HTMLInputElement).value) }), result)
    search('')
  }
  void archiveYears(store, w).then(years => {
    if (!years.length) return root.replaceChildren('보관된 시즌이 없습니다.')
    root.replaceChildren(dropdown('시즌', years.map(y => ({ value: String(y), label: y + '년' })), String(years[0]), v => { void load(+v).catch(error) }), body)
    return load(years[0])
  }).catch(() => { root.replaceChildren('보관소를 읽지 못했습니다.') })
  openDialog('news archive', '기록 보관소', h('h3', {}, '기록 보관소'), root)
}
