import { teamById } from '../data/teams'
import { GAMES_PER_LEVEL } from './rules'
import type { ScheduledGame } from './schedule'
import { leagueField, mlbRecord } from './standings'
import { BIG_GAME_BOOST, mentalOf } from './style'
import { clubKey, type World } from './world'

const LATE_GAMES = 40   // 마지막 이만큼의 경기부터 순위 경쟁을 따진다
const LINE_GAP = 2      // 진출선과의 경기 차
const MAGIC = 3         // 매직넘버

const rec = (w: World, id: string) => w.standings[clubKey(id, 'MLB')]
const behind = (w: World, a: string, b: string) => { const x = rec(w, a), y = rec(w, b); return (x.w - x.l - (y.w - y.l)) / 2 } // a가 b보다 앞선 경기 수

/** 시즌 막판 내 팀(MLB)이 진출선 ±2경기 차 이내이거나 진출·지구 우승 매직넘버가 3 이하인가 */
function pennantRace(world: World, teamId: string): boolean {
  const s = rec(world, teamId), left = GAMES_PER_LEVEL.MLB - s.w - s.l
  if (s.w + s.l < GAMES_PER_LEVEL.MLB - LATE_GAMES || left < 0) return false
  const cmp = mlbRecord(world), { divisions, winners, rest } = leagueField(world, teamById(teamId).league)
  const inField = winners.includes(teamId) || rest.indexOf(teamId) < 3
  const line = inField ? rest[3] : [...winners, ...rest.slice(0, 3)].sort(cmp)[5] // 들어 있으면 첫 탈락권, 아니면 마지막 진출권
  if (Math.abs(behind(world, teamId, line)) <= LINE_GAP) return true
  const magic = (rival: string) => GAMES_PER_LEVEL.MLB + 1 - s.w - rec(world, rival).l // 이 팀을 따돌리기까지
  const myDivision = divisions.find(d => d.includes(teamId))!
  const m = [inField ? magic(line) : 99, myDivision[0] === teamId ? magic(myDivision[1]) : 99]
  return m.some(x => x >= 1 && x <= MAGIC)
}

/** 내 팀의 이 경기가 개막전인가, 올해 마지막 홈경기인가 */
function openerOrFinale(world: World, g: ScheduledGame): boolean {
  const teamId = world.me.teamId, s = world.standings[clubKey(teamId, g.level)]
  if (s.w + s.l === 0) return true
  if (g.home !== teamId) return false
  return !world.schedule.slice(world.dayIndex + 1).some(d => d.games.some(x => x.level === g.level && x.home === teamId))
}

/** 이 경기에서 내 선수가 큰경기형이면 받는 능력치 가산(아니면 0). 포스트시즌·순위 경쟁·개막전·홈 최종전 */
export function bigGameBoost(world: World, g: ScheduledGame, postseason: boolean): number {
  const me = world.me
  if (mentalOf(world, me.playerId).bigGame !== true || (g.home !== me.teamId && g.away !== me.teamId)) return 0
  const big = postseason || (g.level === 'MLB' && pennantRace(world, me.teamId)) || openerOrFinale(world, g)
  return big ? BIG_GAME_BOOST : 0
}
