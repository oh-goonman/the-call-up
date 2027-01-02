import { LEVELS, type Level } from '../data/teams'
import { sumSeasons, type StatLine, type World } from './world'

function subtract(to: Record<string, number>, from: Record<string, number>): void {
  for (const k in from) to[k] = (to[k] ?? 0) - from[k]
}

function remainder(total: StatLine, left: Partial<Record<Level, StatLine>>): StatLine {
  const s = { ...total, bat: { ...total.bat }, pitch: { ...total.pitch } }
  if (total.fld) s.fld = Object.fromEntries(Object.entries(total.fld).map(([k, l]) => [k, { ...l }]))
  if (total.calls) s.calls = { ...total.calls }
  for (const line of Object.values(left)) {
    s.g -= line.g; s.gs -= line.gs; s.field -= line.field
    subtract(s.bat, line.bat); subtract(s.pitch, line.pitch)
    if (line.calls && s.calls) { subtract(s.calls, line.calls); s.calls.zd = Math.round(s.calls.zd * 10) / 10 }
    for (const [pos, l] of Object.entries(line.fld ?? {})) {
      const t = s.fld?.[pos]
      if (!t) continue
      subtract(t, l)
      if (!Object.values(t).some(Boolean)) delete s.fld![pos]
    }
  }
  if (s.fld && !Object.keys(s.fld).length) delete s.fld
  return s
}

/** 실제 출전 직전에만 레벨을 바꾼다. 복귀한 레벨의 누계는 다시 차감 대상에서 뺀다. */
export function enterLevel(w: World, id: string, level: Level): void {
  const played = w.played ??= {}, old = played[id]
  if (old === level) return
  if (old && w.stats[id]) {
    const left = (w.left ??= {})[id] ??= {}
    left[old] = remainder(w.stats[id], left)
    delete left[level]
  }
  played[id] = level
}

/** 시즌 합계에서 다른 레벨을 뺀다. 옛 저장은 내 구단별 기록이나 당시 소속으로 복원한다. */
export function levelStats(w: World, id: string, fallback?: Level): { level: Level; stat: StatLine }[] {
  const total = w.stats[id], left = w.left?.[id]
  let at = w.played?.[id]
  if (!at && id === w.me.playerId) {
    const splits = w.me.splits?.filter(s => s.year === w.year)
    if (splits?.length) return LEVELS.flatMap(level => {
      const lines = splits.filter(s => s.level === level)
      return lines.length ? [{ level, stat: sumSeasons(lines) }] : []
    })
    at = w.me.level
  }
  if (!total) return []
  at ??= fallback ?? (Object.keys(w.clubs).find(k => w.clubs[k].includes(id))?.split(':')[1] as Level ?? 'MLB')
  if (!left) return [{ level: at, stat: total }]
  return LEVELS.flatMap(level => {
    const stat = level === at ? remainder(total, left) : left[level]
    return stat ? [{ level, stat }] : []
  })
}

/** 0을 생략해 저장하기 전의 옛 기록에도 첫 이동부터 같은 분리 규칙을 쓴다. */
export function restoreLevels(w: World): void {
  if (w.played || !Object.keys(w.stats).length) return
  const id = w.me.playerId, rows = levelStats(w, id)
  w.played = {}
  for (const [key, ids] of Object.entries(w.clubs)) for (const p of ids) if (w.stats[p]) w.played[p] = key.split(':')[1] as Level
  if (rows.length > 1 || rows.length && rows[0].level !== w.me.level) {
    w.played[id] = rows.some(r => r.level === w.me.level) ? w.me.level : rows.at(-1)!.level
    for (const r of rows) if (r.level !== w.played[id]) ((w.left ??= {})[id] ??= {})[r.level] = r.stat
  }
}
