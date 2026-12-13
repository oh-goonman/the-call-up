import { createRng, hashSeed, randInt, type Rng } from '../sim/rng'
import { TEAMS, type Level } from '../data/teams'
import { rollWeather, type Weather } from '../sim/weather'
import {
  ALLSTAR_AFTER_SERIES, GAMES_PER_LEVEL, RAIN, ROK_FIRST_SERIES, SEASON_START, SERIES_COUNT, SERIES_LEN, isTravelAfter,
} from './rules'

export type ScheduledGame = {
  level: Level; home: string; away: string
  from?: number      // 다시 잡힌 경기의 원래 날
  resume?: Resume    // 경기 중 비로 멈춘 경기를 이어서 치른다
}
export type Resume = { inning: number; home: number; away: number; winner: string | null; loser: string | null; innings: number; appeared: string[] }
/** 달력 2: 마이너 6연전·낮은 우천 확률·경기 중 비. 없으면 그전 규칙(저장은 다음 시즌부터 2가 된다) */
export type Calendar = 2 | undefined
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

/** 화~일 6연전, 월요일 휴식. 개막 주말은 2연전. 올스타 날은 쉬고 같은 상대를 이어서 만난다 */
function addMinors(rng: Rng, days: ScheduleDay[], year: number): void {
  for (const level of LEVEL_ORDER.slice(1)) {
    let left = GAMES_PER_LEVEL[level], series: ScheduledGame[] | null = null
    for (let d = 0; d < days.length && left > 0; d++) {
      const weekday = new Date(Date.UTC(year, SEASON_START.month - 1, SEASON_START.day + d)).getUTCDay()
      if (weekday === 1) { series = null; continue }
      if (days[d].kind === 'allstar' || (level === 'ROK' && d < ROK_FIRST_SERIES * SERIES_LEN)) continue
      if (level === 'ROK' && !series && left === GAMES_PER_LEVEL.ROK && weekday !== 2) continue // 루키 리그는 화요일에 연다
      series ??= pairUp(rng, level)
      days[d].games.push(...series.map(g => ({ ...g })))
      left--
    }
  }
}

export function buildSchedule(rng: Rng, calendar?: Calendar, year = 2027): ScheduleDay[] {
  const days: ScheduleDay[] = []
  const push = (kind: ScheduleDay['kind'], games: ScheduledGame[]) => days.push({ kind, ...dateOfDay(days.length), games })
  for (let k = 0; k < SERIES_COUNT; k++) {
    const games = LEVEL_ORDER.filter(l => (calendar ? l === 'MLB' : plays(l, k))).flatMap(l => pairUp(rng, l))
    for (let d = 0; d < SERIES_LEN; d++) push('game', games.map(g => ({ ...g })))
    if (k === SERIES_COUNT - 1) break
    if (k === ALLSTAR_AFTER_SERIES) { push('off', []); push('allstar', []); push('off', []) } // 올스타 휴식이 이동일을 대신한다
    else if (isTravelAfter(k)) push('off', [])
  }
  if (calendar) addMinors(rng, days, year)
  return days
}

/** 날씨는 날짜·경기로 정해지는 순수 함수다(RNG 상태를 건드리지 않는다). 재편성 경기는 비가 오지 않는다. */
export function weatherFor(seed: number, year: number, day: number, g: ScheduledGame, makeup: boolean, calendar?: Calendar): Weather {
  const team = TEAMS.find(t => t.id === g.home)!
  const w = rollWeather(createRng(hashSeed(seed, year, day, g.level, g.home, g.away)), team, dateOfDay(day).month, calendar ? RAIN.ppd : RAIN.legacy)
  return makeup ? { ...w, rain: false } : w
}

/** 달력 2에서 경기 중 비가 내려 멈추는 이닝(1~8). 내리지 않으면 null. 날씨처럼 날짜·경기로 정해진다 */
export function stopInning(seed: number, year: number, day: number, g: ScheduledGame): number | null {
  if (TEAMS.find(t => t.id === g.home)!.roof !== 'open') return null
  const rng = createRng(hashSeed(seed, year, day, g.level, g.home, g.away, 'stop'))
  return rng.next() < RAIN.stop ? randInt(rng, 1, 8) : null
}

/** fromDay 다음 날부터 훑어, 같은 두 팀의 같은 레벨 경기가 있는 날(더블헤더) 또는 쉬는 날 중 먼저 오는 날.
 *  달력 2: 메이저의 쉬는 날은 두 팀 모두 경기가 없는 날이고, 마이너는 월요일에 치르지 않고 다시 만날 때만 잡는다. */
export function findMakeupDay(schedule: ScheduleDay[], fromDay: number, g: ScheduledGame, calendar?: Calendar): number | null {
  for (let d = fromDay + 1; d < schedule.length; d++) {
    const day = schedule[d]
    if (day.games.some(x => x.level === g.level && ((x.home === g.home && x.away === g.away) || (x.home === g.away && x.away === g.home)))) return d
    if (!calendar) { if (day.kind === 'off') return d }
    else if (g.level === 'MLB' && day.kind !== 'allstar' && !day.games.some(x => x.level === 'MLB' && [x.home, x.away].some(t => t === g.home || t === g.away))) return d
  }
  return null
}

/** 두 MLB 경기장(홈 구단 id)의 시차(시간). */
export function travelHours(from: string, to: string): number {
  const tz = (id: string) => TEAMS.find(t => t.id === id)!.tz
  return Math.abs(tz(from) - tz(to))
}
