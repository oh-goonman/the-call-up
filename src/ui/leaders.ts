import { totalBases, era } from '../career/metrics'
import { addBatting, addPitching, clubKey, emptyStat, type StatLine, type World } from '../career/world'
import { TEAMS, type Level } from '../data/teams'

export type LeaderRow = { rank: number; id: string; name: string; teamId: string; value: string; me: boolean }
export type Board = { title: string; rows: LeaderRow[]; note?: string }

type Cat = { title: string; get: (s: StatLine) => number; text: (x: number) => string; low?: true; qualify?: (s: StatLine, games: number) => boolean }
const count = (x: number) => String(x)
const rate = (x: number) => x.toFixed(3).replace(/^0/, '')
/** 규정타석·규정이닝: 팀 경기 수 × 3.1타석, × 1이닝 */
const byPa = (s: StatLine, games: number) => s.bat.pa >= games * 3.1
const byOuts = (s: StatLine, games: number) => s.pitch.outs >= games * 3
const ops = ({ bat: b }: StatLine) => {
  const den = b.ab + b.bb + b.hbp + b.sf
  return (den ? (b.h + b.bb + b.hbp) / den : 0) + (b.ab ? totalBases(b) / b.ab : 0)
}
const BATTING: Cat[] = [
  { title: '타율', get: s => (s.bat.ab ? s.bat.h / s.bat.ab : 0), text: rate, qualify: byPa },
  { title: '홈런', get: s => s.bat.hr, text: count },
  { title: '타점', get: s => s.bat.rbi, text: count },
  { title: 'OPS', get: ops, text: rate, qualify: byPa },
  { title: '도루', get: s => s.bat.sb, text: count },
]
const PITCHING: Cat[] = [
  { title: '평균자책점', get: s => era(s.pitch), text: x => x.toFixed(2), low: true, qualify: byOuts },
  { title: '승', get: s => s.pitch.w, text: count },
  { title: '탈삼진', get: s => s.pitch.k, text: count },
  { title: '세이브', get: s => s.pitch.sv, text: count },
  { title: '홀드', get: s => s.pitch.hld, text: count },
]
const TOP = 5

/** 내 선수의 그 레벨 기록과 팀. 레벨별 기록이 없는 예전 저장은 지금 레벨의 시즌 기록을 쓴다 */
function myLine(world: World, level: Level): { teamId: string; stat: StatLine } | null {
  const me = world.me, year = (me.splits ?? []).filter(s => s.year === world.year)
  if (!year.length) {
    const stat = world.stats[me.playerId]
    return me.level === level && !me.freeAgent && stat ? { teamId: me.teamId, stat } : null
  }
  const here = year.filter(s => s.level === level)
  if (!here.length) return null
  const stat = emptyStat()
  for (const s of here) { addBatting(stat.bat, s.stat.bat); addPitching(stat.pitch, s.stat.pitch) }
  return { teamId: here.at(-1)!.teamId, stat }
}

/** 그 레벨·리그의 이번 정규 시즌 순위. 다른 선수는 시즌 합산 기록이라 옮겨 온 선수는 지금 레벨에 나온다 */
export function leaderBoards(world: World, level: Level, league: 'AL' | 'NL', pitcher: boolean): Board[] {
  const myId = world.me.playerId
  const teams = TEAMS.filter(t => t.league === league).map(t => t.id)
  const pool = teams.flatMap(teamId => world.clubs[clubKey(teamId, level)].filter(id => id !== myId).map(id => ({ id, teamId, stat: world.stats[id] })))
  const mine = myLine(world, level)
  if (mine && teams.includes(mine.teamId)) pool.push({ id: myId, ...mine })
  const players = pool.filter(x => x.stat && (world.players[x.id].position === 'P') === pitcher)
  const games = (teamId: string) => { const s = world.standings[clubKey(teamId, level)]; return s.w + s.l }

  return (pitcher ? PITCHING : BATTING).map(cat => {
    const ok = players.filter(x => cat.qualify ? games(x.teamId) > 0 && cat.qualify(x.stat, games(x.teamId)) : cat.get(x.stat) > 0)
    ok.sort((a, b) => (cat.low ? 1 : -1) * (cat.get(a.stat) - cat.get(b.stat)))
    const shown = ok.map(x => cat.text(cat.get(x.stat)))
    const rows: LeaderRow[] = ok.map((x, i) => ({ rank: shown.indexOf(shown[i]) + 1, id: x.id, name: world.players[x.id].name, teamId: x.teamId, value: shown[i], me: x.id === myId }))
    const me = players.find(x => x.id === myId), at = rows.findIndex(r => r.me)
    const note = at >= TOP ? `내 순위: ${rows[at].rank}위 (${rows[at].value})`
      : at < 0 && me && cat.qualify ? `내 선수: 규정 미달 (${cat.text(cat.get(me.stat))})` : undefined
    return { title: cat.title, rows: rows.slice(0, TOP), ...(note && { note }) }
  })
}
