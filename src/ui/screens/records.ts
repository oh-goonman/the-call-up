import { addBatting, addPitching, emptyStat, statOf, type Rating, type StatLine } from '../../career/world'
import { formatBatLine, formatEntry, formatPitchLine, ratingLabel } from '../format'
import type { Ctx } from '../app'
import { h, table } from '../dom'

const line = (s: StatLine, pitcher: boolean) => (pitcher ? formatPitchLine(s.pitch) : formatBatLine(s.bat))

export function renderRecords(ctx: Ctx): HTMLElement {
  const w = ctx.world!, me = w.players[w.me.playerId], pitcher = me.position === 'P'
  const now = statOf(w, me.id)
  const total = emptyStat()
  for (const s of [...w.me.seasons.map(x => x.stat), now]) { total.g += s.g; addBatting(total.bat, s.bat); addPitching(total.pitch, s.pitch) }
  const ratings = (pitcher ? Object.entries(me.pitch!) : Object.entries(me.bat)) as [Rating, number][]
  return h('main', {},
    h('h2', {}, `${me.name} 기록`),
    h('p', {}, `입단: ${formatEntry(w.me.entry)}`),
    h('p', {}, `이번 시즌: ${now.g}경기 · ${line(now, pitcher)}`),
    h('p', {}, `통산: ${total.g}경기 · ${line(total, pitcher)}`),
    w.me.seasons.length ? table(['연도', '소속', '기록'], w.me.seasons.map(s => [s.year, `${s.teamId} ${s.level}`, `${s.stat.g}경기 ${line(s.stat, pitcher)}`])) : null,
    h('h3', {}, '능력치'), table(['능력치', '값'], ratings.map(([k, v]) => [ratingLabel(k), v])),
    h('h3', {}, '수상'), w.me.awards.length ? h('ul', {}, ...w.me.awards.map(a => h('li', {}, a))) : h('p', {}, '아직 수상 기록이 없습니다.'))
}
