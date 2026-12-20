import { teamDisplayName } from '../../data/teams'
import type { Ctx } from '../app'
import { calendar, type CalDay } from '../calendar'
import { h } from '../dom'
import { withEmblem } from '../emblem'
import { inEvent } from '../../career/event-day'
import { intlCalendarDays } from '../tournament'
import { currentMonth, scheduleMonths, scheduleRows, type ScheduleRow } from '../schedule'
import { tabbed } from '../shell'

let month: number | null = null // 고르지 않았으면 이번 달

export function renderSchedule(ctx: Ctx): HTMLElement {
  const w = ctx.world!
  const pick = (m: number) => { month = m; ctx.refresh() }
  if (inEvent(w)) { // 대회 중에는 소속팀 일정을 따로 보지 않는다
    const days = intlCalendarDays(w), months = [...new Set(days.map(d => d.month))]
    const shown = month !== null && months.includes(month) ? month : days.find(d => d.today)?.month ?? months.at(-1)!
    return tabbed('schedule', null, ...calendar(w.intl && !w.afl ? w.intl.year : w.year, shown, months, pick, days.filter(d => d.month === shown)))
  }
  if (w.me.retired || w.me.freeAgent) return tabbed('schedule', null, h('p', {}, w.me.retired ? '은퇴해 남은 일정이 없습니다.' : '소속 팀이 없어 일정이 없습니다.'))
  const months = scheduleMonths(w)
  const shown = month !== null && months.includes(month) ? month : currentMonth(w)
  return tabbed('schedule', null,
    w.phase === 'season' ? null : h('p', { className: 'note' }, w.phase === 'postseason' ? '정규시즌 일정입니다. 포스트시즌 대진은 순위에서 볼 수 있습니다.' : '지난 시즌 일정입니다. 새 일정은 다음 시즌에 나옵니다.'),
    ...calendar(w.year, shown, months, pick, scheduleRows(w, shown).map(r => clubDay(shown, r))))
}

type Opponent = ScheduleRow['opponents'][number]
const rainNote = (o: Opponent) => o.rain ? '우천 순연' : o.suspended ? '서스펜디드' : o.resume ? '이어하기' : o.makeup ? '순연 경기' : ''

function clubDay(month: number, r: ScheduleRow): CalDay {
  const each = (cell: (o: Opponent) => Node | string) => h('span', {}, ...r.opponents.flatMap((o, i) => [i ? ' / ' : '', cell(o)]))
  const [first] = r.opponents
  return {
    month, dom: Number(/(\d+)일/.exec(r.date)![1]), label: r.today ? `${r.date} 오늘` : r.date, today: r.today, home: first?.home,
    name: first ? `${first.home ? '' : '@'}${first.teamId}${r.opponents.length > 1 ? ' DH' : ''}` : undefined,
    result: r.result,
    note: [r.opponents.map(rainNote).filter(Boolean)[0], r.record || r.appearance || r.note].filter(Boolean).join(' · '),
    head: ['상대', '장소', '결과', '출전', '기록'],
    cells: [r.opponents.length ? each(o => withEmblem(o.teamId, teamDisplayName(o.teamId, o.level))) : r.note,
      each(o => `${o.home ? '홈' : '원정'}${o.tie ? ` · ${o.tie}` : ''}${rainNote(o) ? `(${rainNote(o)})` : ''}`),
      r.result, r.appearance, r.record],
  }
}
