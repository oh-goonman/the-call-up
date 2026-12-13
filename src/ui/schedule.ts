import { dateOfDay, type ScheduledGame } from '../career/schedule'
import type { GameEntry, World } from '../career/world'
import { formatBatLine, formatPitchLine } from './format'

export type ScheduleRow = {
  day: number; date: string; past: boolean; today: boolean
  opponents: { teamId: string; home: boolean; makeup: boolean }[]
  note: string                // 상대가 없는 날의 설명
  appearance: string; record: string
}

const WEEKDAY = '일월화수목금토'

export const scheduleMonths = (world: World): number[] => [...new Set(world.schedule.map(d => d.month))]

/** 화면에 처음 보여 줄 달 */
export const currentMonth = (world: World): number => Math.min(dateOfDay(world.dayIndex).month, scheduleMonths(world).at(-1)!)

const appearance = (e: GameEntry): string => e.started ? (e.slot ? `선발 ${e.slot}번` : '선발') : e.played ? (e.role ? '구원 등판' : '교체 출전') : e.sat ? '휴식' : '벤치'

/** 그 달의 날짜별 내 팀 일정. 지난 날은 그때 뛰던 팀으로 보여 준다(경기 점수는 저장하지 않는다). */
export function scheduleRows(world: World, month: number): ScheduleRow[] {
  return world.schedule.flatMap((d, day) => {
    if (d.month !== month) return []
    const past = world.phase !== 'season' || day < world.dayIndex
    const log = (world.me.log ?? []).filter(e => e.y === world.year && e.d === day)
    const [teamId, level] = log[0]?.club.split(':') ?? [world.me.teamId, world.me.level]
    const mine = (g: ScheduledGame) => g.level === level && (g.home === teamId || g.away === teamId)
    const games = [...(world.makeups[day] ?? []).map(g => ({ g, makeup: true })), ...d.games.map(g => ({ g, makeup: false }))].filter(x => mine(x.g))
    const weekday = WEEKDAY[new Date(Date.UTC(world.year, d.month - 1, d.dom)).getUTCDay()]
    return [{
      day, date: `${d.month}월 ${d.dom}일 (${weekday})`, past, today: world.phase === 'season' && day === world.dayIndex,
      opponents: games.map(({ g, makeup }) => ({ teamId: g.home === teamId ? g.away : g.home, home: g.home === teamId, makeup })),
      note: games.length ? '' : d.kind === 'off' ? '이동일' : d.kind === 'allstar' ? '올스타 휴식' : '경기 없음',
      appearance: log.map(appearance).join(' / '),
      record: log.map(e => e.bat && e.played ? formatBatLine(e.bat) : e.pitch ? formatPitchLine(e.pitch) : '').filter(Boolean).join(' / '),
    }]
  })
}
