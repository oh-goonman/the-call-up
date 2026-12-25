import { rate3 } from '../util'
import { totalBases, era } from '../career/metrics'
import { clubKey, type StatLine, type World } from '../career/world'
import { levelStats } from '../career/level-stats'
import { LEVELS, TEAMS, type Level } from '../data/teams'

type LeaderRow = { rank: number; id: string; name: string; teamId: string; value: string; me: boolean }
type Board = { title: string; rows: LeaderRow[]; note?: string }

type Cat = { title: string; get: (s: StatLine) => number; text: (x: number) => string; low?: true; qualify?: (s: StatLine, games: number) => boolean }
const count = (x: number) => String(x)
/** 규정타석·규정이닝: 팀 경기 수 × 3.1타석, × 1이닝 */
const byPa = (s: StatLine, games: number) => s.bat.pa >= games * 3.1
const byOuts = (s: StatLine, games: number) => s.pitch.outs >= games * 3
const ops = ({ bat: b }: StatLine) => {
  const den = b.ab + b.bb + b.hbp + b.sf
  return (den ? (b.h + b.bb + b.hbp) / den : 0) + (b.ab ? totalBases(b) / b.ab : 0)
}
const BATTING: Cat[] = [
  { title: '타율', get: s => (s.bat.ab ? s.bat.h / s.bat.ab : 0), text: rate3, qualify: byPa },
  { title: '홈런', get: s => s.bat.hr, text: count },
  { title: '타점', get: s => s.bat.rbi, text: count },
  { title: 'OPS', get: ops, text: rate3, qualify: byPa },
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

/** 그 레벨·리그의 이번 정규 시즌 순위. 실제로 그 레벨에서 뛴 기록만 센다 */
export function leaderBoards(world: World, level: Level, league: 'AL' | 'NL', pitcher: boolean): Board[] {
  const myId = world.me.playerId
  const teams = TEAMS.filter(t => t.league === league).map(t => t.id)
  const players: { id: string; teamId: string; stat: StatLine }[] = []
  for (const teamId of teams) for (const at of LEVELS) for (const id of world.clubs[clubKey(teamId, at)]) {
    if (id === myId || (world.players[id].position === 'P') !== pitcher || (at !== level && !world.played?.[id])) continue
    const stat = levelStats(world, id, at).find(r => r.level === level)?.stat
    if (stat) players.push({ id, teamId, stat })
  }
  const stat = levelStats(world, myId).find(r => r.level === level)?.stat
  const teamId = world.me.splits?.filter(s => s.year === world.year && s.level === level).at(-1)?.teamId ?? world.me.teamId
  if (stat && teams.includes(teamId) && (world.players[myId].position === 'P') === pitcher) players.push({ id: myId, teamId, stat })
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
