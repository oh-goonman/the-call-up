import type { DayReport } from './day'
import { emptyStat, addBatting, addPitching, type SeasonLine, type StatLine, type World } from './world'

type Count = (s: StatLine) => number
type Mark = [label: string, count: Count]

const HITS: Mark = ['안타', s => s.bat.h], HR: Mark = ['홈런', s => s.bat.hr]
const WINS: Mark = ['승', s => s.pitch.w], SAVES: Mark = ['세이브', s => s.pitch.sv], KS: Mark = ['탈삼진', s => s.pitch.k]

/** 처음 하나가 뉴스인 기록 */
const FIRSTS: Mark[] = [HITS, HR, ['타점', s => s.bat.rbi], ['도루', s => s.bat.sb], WINS, SAVES, KS]
/** 한 시즌·통산에서 넘을 때마다 뉴스인 선 */
const SEASON: [Mark, number[]][] = [[HITS, [100, 150, 200]], [HR, [10, 20, 30, 40, 50]], [['타점', s => s.bat.rbi], [100]], [['도루', s => s.bat.sb], [20, 30, 50]],
  [WINS, [10, 15, 20]], [SAVES, [10, 20, 30, 40]], [KS, [100, 200, 300]]]
const CAREER: [Mark, number[]][] = [[HITS, [500, 1000, 1500, 2000, 3000]], [HR, [100, 200, 300, 400, 500]], [WINS, [50, 100, 150, 200, 300]], [SAVES, [100, 200, 300]], [KS, [500, 1000, 2000, 3000]]]

function sum(lines: SeasonLine[]): StatLine {
  const out = emptyStat()
  for (const { stat } of lines) { out.g += stat.g; addBatting(out.bat, stat.bat); addPitching(out.pitch, stat.pitch) }
  return out
}

/** 오늘 경기로 새로 넘은 기록을 기사 문장으로. 정규시즌 기록(me.splits)에 오늘 것이 더해진 뒤에 부른다 */
export function milestones(world: World, report: DayReport): string[] {
  const games = [report.myGame, report.myGame2].flatMap(g => (g?.played && !g.post && !g.rehab ? [g] : []))
  if (!games.length) return []
  const today = emptyStat()
  for (const g of games) { today.g++; if (g.bat) addBatting(today.bat, g.bat); if (g.pitch) addPitching(today.pitch, g.pitch) }
  const name = world.players[world.me.playerId].name, splits = world.me.splits ?? [], level = games[0].level
  const out: string[] = []
  const say = (what: string) => out.push(`${name}, ${what}.`)

  const all = sum(splits), mlb = sum(splits.filter(s => s.level === 'MLB'))
  const season = sum(splits.filter(s => s.year === world.year))
  const earlier = [...new Set(splits.filter(s => s.year < world.year).map(s => s.year))].map(y => sum(splits.filter(s => s.year === y)))
  /** 오늘 경기 전에는 n에 못 미쳤고 지금은 넘었는가 */
  const crossed = (total: StatLine, count: Count, n: number) => count(total) >= n && count(total) - count(today) < n

  // 메이저 기록이 프로 첫 기록이기도 하면 메이저 쪽만 말한다
  if (level === 'MLB' && crossed(mlb, s => s.g, 1)) say('메이저리그 데뷔')
  else if (crossed(all, s => s.g, 1)) say('프로 데뷔')
  for (const [label, count] of FIRSTS) {
    const first = label === '승' ? '첫 승' : `첫 ${label}`
    if (level === 'MLB' && crossed(mlb, count, 1)) say(`메이저 ${first}`)
    else if (crossed(all, count, 1)) say(`프로 ${first}`)
  }
  for (const [[label, count], lines] of SEASON) for (const n of lines) {
    if (!crossed(season, count, n)) continue
    if (label === '홈런' && n === 10 && !earlier.some(s => count(s) >= 10)) say(`${earlier.length ? '생애' : '데뷔'} 첫 ${earlier.length ? '' : '시즌 '}두 자릿수 홈런`)
    else say(`시즌 ${n}${label} 달성`)
  }
  for (const [[label, count], lines] of CAREER) for (const n of lines) if (crossed(all, count, n)) say(`프로 통산 ${n}${label} 달성`)

  for (const { bat, pitch } of games) {
    if (bat && bat.h >= 4 && bat.d && bat.t && bat.hr) say('사이클링 히트')
    if (bat && bat.hr >= 3) say(`한 경기 ${bat.hr}홈런`)
    if (pitch && pitch.sho) say('완봉승')
    if (pitch && pitch.k >= 10) say(`한 경기 ${pitch.k}탈삼진`)
  }
  return out
}
