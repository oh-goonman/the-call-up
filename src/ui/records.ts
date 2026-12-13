import { LEVEL_NAME_KO, LEVELS, NATIONALITY_KO, TEAMS, type Level } from '../data/teams'
import { TOURNAMENT_KO } from '../career/intl/offseason'
import type { IntlResult } from '../career/intl/tournament'
import { addBatting, addPitching, emptyBat, emptyPitch, emptyStat, statOf, type SeasonLine, type StatLine, type World } from '../career/world'

type Row = (string | number)[]
const INTL_RESULT_KO: Record<IntlResult, string> = { champion: '우승', runnerUp: '준우승', semi: '4강', group: '조별 탈락' }
/** partial: 승패·세이브를 적기 전의 기록이 섞여 있다 */
type Line = { year: number; teamId: string; level: Level | null; stat: StatLine; partial: boolean }

const rate = (a: number, b: number) => (b ? (a / b).toFixed(3).replace(/^0/, '') : '-')
const per = (a: number, b: number, digits = 2) => (b ? (a / b).toFixed(digits) : '-')

const HITTER: [string, (s: StatLine) => string | number][] = [
  ['G', s => s.g], ['PA', s => s.bat.pa], ['AB', s => s.bat.ab], ['R', s => s.bat.r], ['H', s => s.bat.h], ['2B', s => s.bat.d], ['3B', s => s.bat.t], ['HR', s => s.bat.hr],
  ['RBI', s => s.bat.rbi], ['BB', s => s.bat.bb], ['HBP', s => s.bat.hbp], ['SO', s => s.bat.k], ['SB', s => s.bat.sb], ['CS', s => s.bat.cs],
  ['AVG', s => rate(s.bat.h, s.bat.ab)],
  ['OBP', s => rate(s.bat.h + s.bat.bb + s.bat.hbp, s.bat.ab + s.bat.bb + s.bat.hbp + s.bat.sf)],
  ['SLG', s => rate(totalBases(s), s.bat.ab)],
  ['OPS', s => { const b = s.bat, pa = b.ab + b.bb + b.hbp + b.sf; return pa && b.ab ? rate((b.h + b.bb + b.hbp) / pa + totalBases(s) / b.ab, 1) : '-' }],
]
const totalBases = (s: StatLine) => s.bat.h + s.bat.d + 2 * s.bat.t + 3 * s.bat.hr

const DECISIONS = ['W', 'L', 'CG', 'SHO', 'SV', 'HLD']
const PITCHER: [string, (s: StatLine) => string | number][] = [
  ['W', s => s.pitch.w], ['L', s => s.pitch.l], ['ERA', s => per(s.pitch.r * 27, s.pitch.outs)], ['G', s => s.g], ['GS', s => s.gs],
  ['CG', s => s.pitch.cg], ['SHO', s => s.pitch.sho], ['SV', s => s.pitch.sv], ['HLD', s => s.pitch.hld],
  ['IP', s => `${Math.floor(s.pitch.outs / 3)}.${s.pitch.outs % 3}`], ['H', s => s.pitch.h], ['R', s => s.pitch.r], ['ER', s => s.pitch.r], // 실책이 없어 ER = R
  ['HR', s => s.pitch.hr], ['BB', s => s.pitch.bb], ['HBP', s => s.pitch.hbp], ['SO', s => s.pitch.k],
  ['WHIP', s => per((s.pitch.h + s.pitch.bb) * 3, s.pitch.outs)], ['K/9', s => per(s.pitch.k * 27, s.pitch.outs)],
]

/** 한 해 전체에서 구단별 줄을 뺀 나머지. 구단별로 나누기 전에 쌓인 기록이다 */
function remainder(total: StatLine, parts: SeasonLine[]): StatLine {
  const rest = emptyStat()
  rest.g = total.g - parts.reduce((a, p) => a + p.stat.g, 0)
  rest.gs = total.gs - parts.reduce((a, p) => a + p.stat.gs, 0)
  for (const k of Object.keys(emptyBat()) as (keyof StatLine['bat'])[]) rest.bat[k] = (total.bat[k] ?? 0) - parts.reduce((a, p) => a + (p.stat.bat[k] ?? 0), 0)
  for (const k of Object.keys(emptyPitch()) as (keyof StatLine['pitch'])[]) rest.pitch[k] = (total.pitch[k] ?? 0) - parts.reduce((a, p) => a + (p.stat.pitch[k] ?? 0), 0)
  return rest
}

function lines(world: World): Line[] {
  const splits = world.me.splits ?? []
  const years = [...world.me.seasons]
  if (!years.some(s => s.year === world.year)) years.push({ year: world.year, teamId: world.me.teamId, level: world.me.level, stat: statOf(world, world.me.playerId) })
  return years.sort((a, b) => a.year - b.year).flatMap(total => {
    const parts = splits.filter(s => s.year === total.year)
    const rest = remainder(total.stat, parts)
    const old: Line[] = rest.g > 0 ? [{ year: total.year, teamId: total.teamId, level: null, stat: rest, partial: true }] : []
    return [...old, ...parts.map(p => ({ ...p, partial: false }))]
  })
}

export function recordTables(world: World): { head: string[]; season: Row[]; career: Row[]; post: Row[]; intl: Row[] } {
  const cols = world.players[world.me.playerId].position === 'P' ? PITCHER : HITTER
  const cells = (s: StatLine, partial: boolean) => cols.map(([name, get]) => (partial && DECISIONS.includes(name) ? '-' : get(s)))
  const all = lines(world)
  const label = (level: Level | null) => (level === null ? '-' : level === 'MLB' ? 'MLB' : LEVEL_NAME_KO[level])
  const career = [...[...LEVELS].reverse(), null].flatMap(level => {
    const group = all.filter(l => l.level === level)
    if (!group.length) return []
    const sum = emptyStat()
    for (const { stat } of group) { sum.g += stat.g; sum.gs += stat.gs; addBatting(sum.bat, stat.bat); addPitching(sum.pitch, stat.pitch) }
    return [[level === null ? '구분 전' : label(level), ...cells(sum, level === null)]]
  })
  const team = (id: string) => TEAMS.find(t => t.id === id)?.nameKo ?? id
  return {
    head: cols.map(c => c[0]),
    intl: (world.me.intl ?? []).map(l => [l.year, TOURNAMENT_KO[l.kind], NATIONALITY_KO[l.nation], INTL_RESULT_KO[l.result], ...cells(l.stat, false)]),
    post: (world.me.postSplits ?? []).map(l => [l.year, team(l.teamId), ...cells(l.stat, false)]),
    season: all.map(l => [l.year, team(l.teamId), label(l.level), ...cells(l.stat, l.partial)]),
    career,
  }
}
