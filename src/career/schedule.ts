import { createRng, hashSeed, randInt, type Rng } from '../sim/rng'
import { TEAMS, type Level } from '../data/teams'
import { rollWeather, type Weather } from '../sim/weather'
import {
  ALLSTAR_AFTER_SERIES, GAMES_PER_LEVEL, ROK_FIRST_SERIES, SEASON_START, SERIES_COUNT, SERIES_LEN, isTravelAfter,
} from './rules'

export type ScheduledGame = { level: Level; home: string; away: string }
export type ScheduleDay = { kind: 'game' | 'off' | 'allstar'; month: number; dom: number; games: ScheduledGame[] }

const MONTH_LEN: Record<number, number> = { 3: 31, 4: 30, 5: 31, 6: 30, 7: 31, 8: 31, 9: 30, 10: 31, 11: 30 }

/** 개막일(3월 27일)부터 i일째의 날짜. 시즌이 끝난 뒤(포스트시즌)에도 센다. */
export function dateOfDay(i: number): { month: number; dom: number } {
  let month = SEASON_START.month, dom = SEASON_START.day + i
  while (dom > MONTH_LEN[month]) { dom -= MONTH_LEN[month]; month++ }
  return { month, dom }
}

const LEVEL_ORDER: Level[] = ['MLB', 'AAA', 'AA', 'A+', 'A', 'ROK']
const plays = (level: Level, k: number): boolean => {
  const n = GAMES_PER_LEVEL[level] / SERIES_LEN
  const first = level === 'ROK' ? ROK_FIRST_SERIES : 0
  return k >= first && k < first + n
}

function pairUp(rng: Rng, level: Level): ScheduledGame[] {
  const ids = TEAMS.map(t => t.id)
  for (let i = ids.length - 1; i > 0; i--) { const j = randInt(rng, 0, i); [ids[i], ids[j]] = [ids[j], ids[i]] }
  const out: ScheduledGame[] = []
  for (let i = 0; i < ids.length; i += 2) out.push(rng.next() < 0.5 ? { level, home: ids[i], away: ids[i + 1] } : { level, home: ids[i + 1], away: ids[i] })
  return out
}

export function buildSchedule(rng: Rng): ScheduleDay[] {
  const days: ScheduleDay[] = []
  const push = (kind: ScheduleDay['kind'], games: ScheduledGame[]) => days.push({ kind, ...dateOfDay(days.length), games })
  for (let k = 0; k < SERIES_COUNT; k++) {
    const games = LEVEL_ORDER.filter(l => plays(l, k)).flatMap(l => pairUp(rng, l))
    for (let d = 0; d < SERIES_LEN; d++) push('game', games.map(g => ({ ...g })))
    if (k === SERIES_COUNT - 1) break
    if (k === ALLSTAR_AFTER_SERIES) { push('off', []); push('allstar', []); push('off', []) } // 올스타 휴식이 이동일을 대신한다
    else if (isTravelAfter(k)) push('off', [])
  }
  return days
}

/** 날씨는 날짜·경기로 정해지는 순수 함수다(RNG 상태를 건드리지 않는다). 재편성 경기는 비가 오지 않는다. */
export function weatherFor(seed: number, year: number, day: number, g: ScheduledGame, makeup: boolean): Weather {
  const team = TEAMS.find(t => t.id === g.home)!
  const w = rollWeather(createRng(hashSeed(seed, year, day, g.level, g.home, g.away)), team, dateOfDay(day).month)
  return makeup ? { ...w, rain: false } : w
}

/** fromDay 다음 날부터 훑어, 같은 두 팀의 같은 레벨 경기가 있는 날(더블헤더) 또는 쉬는 날 중 먼저 오는 날. */
export function findMakeupDay(schedule: ScheduleDay[], fromDay: number, g: ScheduledGame): number | null {
  for (let d = fromDay + 1; d < schedule.length; d++) {
    const day = schedule[d]
    if (day.games.some(x => x.level === g.level && ((x.home === g.home && x.away === g.away) || (x.home === g.away && x.away === g.home)))) return d
    if (day.kind === 'off') return d
  }
  return null
}

/** 그날 MLB 경기장과 직전 MLB 경기장의 시차(시간). 어느 쪽이 없으면 0. 순연 경기는 보지 않는다. */
export function travelHours(schedule: ScheduleDay[], day: number, teamId: string): number {
  const venue = (d: number) => schedule[d]?.games.find(g => g.level === 'MLB' && (g.home === teamId || g.away === teamId))?.home
  const tz = (id: string) => TEAMS.find(t => t.id === id)!.tz
  const today = venue(day)
  if (!today) return 0
  for (let d = day - 1; d >= 0; d--) {
    const last = venue(d)
    if (last) return Math.abs(tz(today) - tz(last))
  }
  return 0
}
