import type { World } from '../career/world'
import { levelStats } from '../career/level-stats'
import { archiveSeasons, type KeyValueStore } from '../save'
import { h, table } from './dom'
import type { YearNote } from '../career/year-notes'
import { formatSalary, playerInfo } from './format'
import { keyStats } from './records'
import { openDialog } from './modal'

/** 선수 정보 창에는 연도별 원본 중 이 선수의 기록만 남긴다. */
export async function careerRows(store: KeyValueStore, w: World, id: string) {
  const rows: (string | number)[][] = []
  const add = (year: number, age: number, pitcher: boolean, lines: ReturnType<typeof levelStats>, note: YearNote = {}) => {
    const extra = [...(note.awards ?? []), ...(note.hurt ? [`부상 ${note.hurt}일`] : []), ...(note.salaryK ? [`연봉 ${formatSalary(note.salaryK)}`] : [])].join(' · ')
    lines.filter(x => x.stat.g).forEach(({ level, stat }, i) => rows.push([year, age, note.team ?? '－', level, stat.g, keyStats(stat, pitcher).join(' · '), i ? '' : extra]))
  }
  const player = w.players[id] ?? w.departed?.[id]
  const seat = Object.entries(w.clubs).find(([, ids]) => ids.includes(id))?.[0].split(':')[0]
  // 비시즌에 한 살 더한 뒤에도 막 끝난 시즌은 그때 나이로 보인다
  if (player) add(w.year, w.players[id] && w.aged ? player.age - 1 : player.age, player.position === 'P', levelStats(w, id), { ...w.yearNotes?.[id], team: seat })
  let name = player?.name
  for await (const a of archiveSeasons(store, w)) {
    const p = a.players[id]
    if (!p) continue
    name ??= p.name
    add(a.year, p.age, p.position === 'P', a.lines[id] ?? [], a.notes?.[id])
  }
  return { name, rows }
}

/** 현역 정보는 즉시 표시하고, 은퇴한 선수도 보관소에서 찾아 준다. */
export function showPlayer(w: World, id: string, store: KeyValueStore): void {
  const info = playerInfo(w, id), title = h('h3', {}, info?.name ?? '선수 정보')
  const body = h('div', { className: 'records' }, '기록을 읽고 있습니다.')
  const box = openDialog('ask player', info?.name ?? '선수 정보', title,
    info ? h('dl', {}, ...info.rows.map(([k, v]) => h('div', {}, h('dt', {}, k), h('dd', {}, v)))) : null,
    h('h4', {}, '연도별 기록'), body)
  void careerRows(store, w, id).then(({ name, rows }) => {
    if (!box.open) return
    if (name) title.textContent = name
    body.replaceChildren(rows.length ? table(['연도', '나이', '팀', '레벨', '경기', '주요 성적', '비고'], rows) : '출전 기록이 없습니다.')
  }).catch(() => { body.textContent = '기록을 읽지 못했습니다.' })
}
