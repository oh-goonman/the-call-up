import type { Player } from '../sim/types'
import type { Level } from '../data/teams'
import { DEFAULT_BASE, levelBaselines, statScore, type Baseline } from './metrics'
import { levelStats } from './level-stats'
import { sumSeasons, type StatLine, type World } from './world'
import { closeNotes, type YearNote } from './year-notes'

type Bio = Pick<Player, 'name' | 'age' | 'position' | 'bats' | 'throws'>
export type Archive = {
  year: number
  lg: Partial<Record<Level, Baseline>>
  players: Record<string, Bio>
  lines: Record<string, { level: Level; stat: StatLine }[]>
  notes?: Record<string, YearNote>
}
export type SeasonPoint = [year: number, level: Level, sample: number, score: number]
export const HISTORY = 3 // 평가를 위해 메모리에 두는 지난 시즌 수

function bio({ name, position, bats, throws, age }: Player, years: number): Bio {
  return { name, position, bats, throws, age: age - years }
}

/** 비시즌에 명단을 떠나더라도 다음 시즌을 열 때까지 이름과 기록을 남긴다. */
export function preserve(w: World, id: string): void {
  if (w.players[id]) (w.departed ??= {})[id] = bio(w.players[id], w.aged ? 1 : 0)
}

/** 시즌 원본에서 평가용 표본과 점수를 다시 만든다. 대체 저장에서도 같은 정밀도를 쓴다. */
export function rememberSeason(w: World, a: Archive): void {
  const points = w.history ??= {}
  for (const [id, lines] of Object.entries(a.lines)) {
    const pitcher = a.players[id].position === 'P'
    for (const { level, stat } of lines) {
      const n = pitcher ? stat.pitch.outs : stat.bat.pa
      if (n) (points[id] ??= []).push([a.year, level, n, Math.round(statScore(stat, pitcher, a.lg[level] ?? DEFAULT_BASE) * 100) / 100])
    }
  }
}

/** 시즌 교체는 동기 함수다. 다음 저장이 성공할 때까지 원본을 쓰기 대기열에도 남긴다. */
export function closeSeason(w: World): void {
  const notes = closeNotes(w)
  if (!Object.keys(w.stats).length) { delete w.aged; delete w.departed; return }
  const a: Archive = { year: w.year, lg: levelBaselines(w), players: w.departed ?? {}, lines: {} }
  for (const [id, p] of Object.entries(w.players)) a.players[id] = bio(p, w.aged ? 1 : 0)
  for (const id in w.stats) if (a.players[id]) a.lines[id] = levelStats(w, id)
  a.notes = Object.fromEntries(Object.entries(notes).filter(([id]) => a.players[id]))
  for (const [id, rows] of Object.entries(w.history ?? {})) {
    const keep = rows.filter(([year]) => year > w.year - HISTORY && year < w.year)
    if (keep.length && w.players[id]) w.history![id] = keep
    else delete w.history![id]
  }
  rememberSeason(w, a)
  w.recentYears = [...(w.recentYears ?? []).filter(x => x.year < w.year && x.year > w.year - HISTORY), a]
  const pending = w.pendingYears ??= {}
  pending[w.year] = a
  delete w.departed
  delete w.aged
}

/** 옛 파일은 내 연도별 기록만 확실하다. 같은 해의 합계보다 구단별 원본을 우선한다. */
export function migrateCareer(w: World): void {
  if (w.archiveYear || w.history) return
  const id = w.me.playerId, splits = w.me.splits ?? []
  const years = [...new Set([...w.me.seasons, ...splits].map(s => s.year))].filter(y => y < w.year).sort()
  for (const year of years) {
    const rows = splits.some(s => s.year === year) ? splits : w.me.seasons
    const lines = rows.filter(s => s.year === year)
    const a: Archive = { year, lg: w.lgPast?.[year] ?? {}, players: { [id]: bio(w.players[id], w.year - year) },
      lines: { [id]: [...new Set(lines.map(s => s.level))].map(level => ({ level, stat: sumSeasons(lines.filter(s => s.level === level)) })) } }
    const pending = w.pendingYears ??= {}
    pending[year] = a
    if (year >= w.year - HISTORY) {
      const recent = w.recentYears ??= []
      recent.push(a)
      rememberSeason(w, a)
    }
  }
}
