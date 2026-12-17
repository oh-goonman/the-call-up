import { createRng, hashSeed, randInt, type Rng } from '../sim/rng'
import { TEAMS, type Level, teamById } from '../data/teams'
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
/** 달력 2: 마이너 6연전·낮은 우천 확률·경기 중 비. 달력 3: 거기에 메이저 상대 편성(지구·리그·인터리그 비율). 없으면 그전 규칙(저장은 다음 시즌부터 최신이 된다) */
export type Calendar = 2 | 3 | undefined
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

/**
 * 메이저 54개 시리즈의 상대 편성. 팀마다 같은 지구 4팀과 16시리즈, 같은 리그 타지구 10팀과 22시리즈, 인터리그 16시리즈(48경기·66경기·48경기).
 * 시리즈는 3연전만 둔다(2·4연전은 날짜 구조가 달라 넣지 않았다). 실패하면 null.
 * shortcut: 현실은 52·64·46경기, 시리즈 길이 2~4. 일정 날짜 구조를 풀 때 맞춘다.
 */
function mlbSeries(rng: Rng): ScheduledGame[][] | null {
  for (let attempt = 0; attempt < 30; attempt++) { const s = tryMlbSeries(rng); if (s) return s }
  return null
}

function tryMlbSeries(rng: Rng): ScheduledGame[][] | null {
  const idx = new Map(TEAMS.map((t, i) => [t.id, i]))
  const n = TEAMS.length, need: number[][] = TEAMS.map(() => TEAMS.map(() => 0))
  const add = (a: number, b: number, k = 1) => { need[a][b] += k; need[b][a] += k }
  for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) {
    const x = TEAMS[a], y = TEAMS[b]
    add(a, b, x.league !== y.league ? 0 : x.division === y.division ? 4 : 2)
  }
  const divs = ['East', 'Central', 'West'] as const
  for (const lg of ['AL', 'NL'] as const) {
    const by = divs.map(d => TEAMS.filter(t => t.league === lg && t.division === d).map(t => idx.get(t.id)!))
    const ring = [0, 1, 2, 3, 4].flatMap(j => by.map(d => d[j])) // 이웃은 늘 다른 지구
    ring.forEach((a, i) => add(a, ring[(i + 1) % ring.length], 1))
  }
  const al = TEAMS.filter(t => t.league === 'AL').map(t => idx.get(t.id)!), nl = TEAMS.filter(t => t.league === 'NL').map(t => idx.get(t.id)!)
  for (const a of al) for (const b of nl) add(a, b, 1)
  al.forEach((a, i) => add(a, nl[i], 1)) // 인터리그 라이벌 한 팀은 한 시리즈를 더
  const slots: [number, number][][] = []
  for (let s = 0; s < SERIES_COUNT; s++) {
    let m: [number, number][] | null = null
    for (let tries = 0; tries < 300 && !m; tries++) m = matching(rng, need)
    if (!m) return null
    for (const [a, b] of m) { need[a][b]--; need[b][a]-- }
    slots.push(m)
  }
  const home = TEAMS.map(() => 0)
  return slots.map(m => m.map(([a, b]): ScheduledGame => {
    const h = home[a] === home[b] ? (rng.next() < 0.5 ? a : b) : home[a] < home[b] ? a : b
    home[h]++
    return { level: 'MLB', home: TEAMS[h].id, away: TEAMS[h === a ? b : a].id }
  }))
}

/** need가 남은 쌍만으로 완전 매칭을 찾는다(무작위 그리디 + 교환 보정). */
function matching(rng: Rng, need: number[][]): [number, number][] | null {
  const n = need.length, mate: number[] = new Array(n).fill(-1)
  const order = [...Array(n).keys()]
  for (let i = n - 1; i > 0; i--) { const j = randInt(rng, 0, i); [order[i], order[j]] = [order[j], order[i]] }
  order.sort((a, b) => need[a].filter(x => x > 0).length - need[b].filter(x => x > 0).length)
  for (const u of order) {
    if (mate[u] >= 0) continue
    const free = order.filter(v => v !== u && mate[v] < 0 && need[u][v] > 0)
    if (free.length) { const v = free[randInt(rng, 0, free.length - 1)]; mate[u] = v; mate[v] = u; continue }
    const w = order.find(v => v !== u && mate[v] < 0) // 짝이 없는 다른 팀: 이미 짝지은 (a,b)를 풀어 u-a, b-w로 다시 묶는다
    if (w === undefined) return null
    let fixed = false
    for (const a of order) {
      const b = mate[a]
      if (b < 0 || !(need[u][a] > 0 && need[b][w] > 0)) continue
      mate[u] = a; mate[a] = u; mate[b] = w; mate[w] = b; fixed = true; break
    }
    if (!fixed) return null
  }
  return order.filter(a => a < mate[a]).map(a => [a, mate[a]] as [number, number])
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
  const mlb = calendar === 3 ? mlbSeries(rng) : null
  const push = (kind: ScheduleDay['kind'], games: ScheduledGame[]) => days.push({ kind, ...dateOfDay(days.length), games })
  for (let k = 0; k < SERIES_COUNT; k++) {
    const games = LEVEL_ORDER.filter(l => (calendar ? l === 'MLB' : plays(l, k))).flatMap(l => (l === 'MLB' && mlb ? mlb[k] : pairUp(rng, l)))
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
  const team = teamById(g.home)
  const w = rollWeather(createRng(hashSeed(seed, year, day, g.level, g.home, g.away)), team, dateOfDay(day).month, calendar ? RAIN.ppd : RAIN.legacy)
  return makeup ? { ...w, rain: false } : w
}

/** 달력 2에서 경기 중 비가 내려 멈추는 이닝(1~8). 내리지 않으면 null. 날씨처럼 날짜·경기로 정해진다 */
export function stopInning(seed: number, year: number, day: number, g: ScheduledGame): number | null {
  if (teamById(g.home).roof !== 'open') return null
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
  const tz = (id: string) => teamById(id).tz
  return Math.abs(tz(from) - tz(to))
}
