import { teamById } from '../../data/teams'
import type { Ctx } from '../app'
import { h, table } from '../dom'
import { dropdown } from '../dropdown'
import { withEmblem } from '../emblem'
import { intlTabs, renderIntlSchedule, showEvent } from '../tournament'
import { currentMonth, scheduleMonths, scheduleRows, type ScheduleRow } from '../schedule'

let month: number | null = null // 고르지 않았으면 이번 달

const name = (id: string) => teamById(id).nameKo

export function renderSchedule(ctx: Ctx): HTMLElement {
  const w = ctx.world!
  if (showEvent(ctx)) return renderIntlSchedule(ctx)
  if (w.me.retired || w.me.freeAgent) return h('main', {}, h('h2', {}, '일정'), intlTabs(ctx), h('p', {}, w.me.retired ? '은퇴해 남은 일정이 없습니다.' : '소속 팀이 없어 일정이 없습니다.'))
  const months = scheduleMonths(w)
  const shown = month !== null && months.includes(month) ? month : currentMonth(w)
  const rows = scheduleRows(w, shown)
  const each = (r: ScheduleRow, cell: (o: ScheduleRow['opponents'][number]) => Node | string) =>
    h('span', {}, ...r.opponents.flatMap((o, i) => [i ? ' / ' : '', cell(o)]))
  const box = table(['날짜', '상대', '장소', '결과', '출전', '기록'], rows.map(r => [
    r.today ? `${r.date} 오늘` : r.date,
    r.opponents.length ? each(r, o => withEmblem(o.teamId, name(o.teamId))) : r.note,
    each(r, o => `${o.home ? '홈' : '원정'}${o.tie ? ` · ${o.tie}` : ''}${o.rain ? '(우천 순연)' : o.suspended ? '(서스펜디드)' : o.resume ? '(이어하기)' : o.makeup ? '(순연 경기)' : ''}`),
    r.result, r.appearance, r.record,
  ]))
  const today = box.querySelectorAll('tbody tr')[rows.findIndex(r => r.today)] as HTMLElement | undefined
  if (today) {
    today.className = 'today'
    // 화면에 붙은 뒤에 오늘 줄이 보이게 표 안에서만 내린다
    queueMicrotask(() => { box.scrollTop = today.getBoundingClientRect().top - box.getBoundingClientRect().top - today.offsetHeight * 2 })
  }
  return h('main', {},
    h('h2', {}, '일정'),
    intlTabs(ctx),
    h('div', { className: 'row' }, dropdown('월', months.map(m => ({ value: String(m), label: `${m}월` })), String(shown), v => { month = Number(v); ctx.refresh() })),
    w.phase === 'season' ? null : h('p', { className: 'note' }, w.phase === 'postseason' ? '정규시즌 일정입니다. 포스트시즌 대진은 순위에서 볼 수 있습니다.' : '지난 시즌 일정입니다. 새 일정은 다음 시즌에 나옵니다.'),
    box)
}
