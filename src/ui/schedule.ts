import { pastRainouts } from '../career/day'
import { dateOfDay, weatherFor, type ScheduledGame } from '../career/schedule'
import { POSITION_KO } from '../career/rules'
import { teamById, type Level } from '../data/teams'
import { inMinorPost } from '../career/minor-post'
import type { GameEntry, World } from '../career/world'
import { formatBatLine, formatPitchLine } from './format'

export type ScheduleRow = {
  day: number; date: string; past: boolean; today: boolean
  opponents: { teamId: string; level: Level; home: boolean; makeup: boolean; rain: boolean; suspended: boolean; resume: boolean; tie: '' | '지구' | '리그' | '인터리그' }[]
  note: string                // 상대가 없는 날의 설명
  appearance: string; record: string; result: string
}

const WEEKDAY = '일월화수목금토'

const tieOf = (mine: string, other: string): '지구' | '리그' | '인터리그' => {
  const a = teamById(mine), b = teamById(other)
  return a.league !== b.league ? '인터리그' : a.division === b.division ? '지구' : '리그'
}

const result = ([mine, theirs]: [number, number]): string => `${mine > theirs ? '승' : mine < theirs ? '패' : '무'} ${mine}:${theirs}`

export const scheduleMonths = (world: World): number[] => [...new Set(world.schedule.map(d => d.month))]

/** 화면에 처음 보여 줄 달 */
export const currentMonth = (world: World): number => Math.min(dateOfDay(world.dayIndex).month, scheduleMonths(world).at(-1)!)

const appearance = (e: GameEntry): string => e.out ? '결장' : e.started ? (e.slot ? `선발 ${e.slot}번` : '선발') + (e.pos ? ` · ${POSITION_KO[e.pos]}` : '') : e.played ? (e.role ? '구원 등판' : '교체 출전') : (e.sat && !e.declined) || e.rest ? '휴식' : '벤치'

/** 그 달의 날짜별 내 팀 일정. 지난 날은 그때 뛰던 팀으로 보여 준다(점수는 내 경기 기록에 있는 것만). */
export function scheduleRows(world: World, month: number): ScheduleRow[] {
  const before = world.phase === 'season' ? world.dayIndex : world.schedule.length
  const cache: Partial<Record<Level, ReturnType<typeof pastRainouts>>> = {}
  // 지난 날의 순연·이어하기 경기. 달력 2 이전 저장은 남긴 것이 없어 날씨로 되짚는다
  const played = (level: Level) => world.calendar ? world.madeUp ?? {} : (cache[level] ??= pastRainouts(world, level, before)).makeups
  const stopped = [...Object.values(world.madeUp ?? {}), ...Object.values(world.makeups)].flat().filter(g => g.resume)
  return world.schedule.flatMap((d, day) => {
    if (d.month !== month) return []
    const past = world.phase !== 'season' || day < world.dayIndex
    const log = (world.me.log ?? []).filter(e => e.y === world.year && e.d === day)
    const [teamId, level] = log[0]?.club.split(':') ?? [world.me.teamId, world.me.level]
    const mine = (g: ScheduledGame) => g.level === level && (g.home === teamId || g.away === teamId)
    const games = [...((past ? played(level as Level) : world.makeups)[day] ?? []).map(g => ({ g, makeup: true, rain: false, suspended: false })),
      ...d.games.map(g => ({
        g, makeup: false, rain: past && weatherFor(world.seed, world.year, day, g, false, world.calendar).rain,
        suspended: stopped.some(x => x.from === day && x.level === g.level && x.home === g.home),
      }))].filter(x => mine(x.g))
    const weekday = WEEKDAY[new Date(Date.UTC(world.year, d.month - 1, d.dom)).getUTCDay()]
    return [{
      day, date: `${d.month}월 ${d.dom}일 (${weekday})`, past, today: world.phase === 'season' && day === world.dayIndex,
      opponents: games.map(({ g, makeup, rain, suspended }) => ({ teamId: g.home === teamId ? g.away : g.home, level: g.level, home: g.home === teamId, makeup, rain, suspended, resume: !!g.resume,
        tie: level === 'MLB' ? tieOf(teamId, g.home === teamId ? g.away : g.home) : '' })),
      note: games.length ? '' : d.kind === 'allstar' ? '올스타 휴식' : world.calendar && level !== 'MLB' ? '휴식일' : d.kind === 'off' ? '이동일' : '경기 없음',
      appearance: log.map(appearance).join(' / '),
      result: log.flatMap(e => e.score ? [result(e.score)] : []).join(' / '),
      record: log.map(e => e.bat && e.played ? formatBatLine(e.bat) : e.pitch ? formatPitchLine(e.pitch) : '').filter(Boolean).join(' / '),
    }]
  })
}

/** 올해 포스트시즌 내 팀 경기(오래된 것부터). 일정표에는 없는 경기다 */
export function postRows(world: World): { day: number; opponent: { teamId: string; level: Level }; result: string; record: string; appearance: string }[] {
  return (world.me.postLog ?? []).filter(e => e.y === world.year).map(e => ({
    day: e.d, opponent: { teamId: e.opp, level: e.club.split(':')[1] as Level }, result: e.score ? result(e.score) : '',
    record: e.bat && e.played ? formatBatLine(e.bat) : e.pitch ? formatPitchLine(e.pitch) : '', appearance: appearance(e),
  }))
}

/** 내 팀이 지금 치르는(치른) 포스트시즌에 있고 내가 그 레벨인가 */
export function inMyPostseason(world: World): boolean {
  const ps = world.postseason, team = world.me.teamId
  if (world.phase === 'postseason') return world.me.level === 'MLB' && !!ps && [...ps.seeds.AL, ...ps.seeds.NL].includes(team)
  return world.phase === 'season' && inMinorPost(world)
}
