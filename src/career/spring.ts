import { aflBonus } from './afl'
import { LEVELS, TEAMS, teamDisplayName, type Level } from '../data/teams'
import { simulateGame, type TeamGameSide } from '../sim/game'
import { defaultPlan } from '../sim/plan'
import type { Player } from '../sim/types'
import { INDOOR } from '../sim/weather'
import { replaceable } from './freeagents'
import { buildSide, buildSideFrom, rotationOf } from './lineup'
import { overall } from './overall'
import { springScore, merit } from './perf'
import { OFFSEASON } from './rules'
import { addBatting, addPitching, clubKey, emptyStat, worldRng, type StatLine, type World } from './world'

const me = (w: World): Player => w.players[w.me.playerId]

/** 메이저에서 내가 밀어낼 자리: 같은 포지션(없으면 야수 전체)에서 가장 약한 선수 */
export function majorRival(world: World): Player | null {
  const id = world.me.playerId, team = world.me.teamId
  const rival = replaceable(world, team, me(world).position, 'MLB')
    ?? world.clubs[clubKey(team, 'MLB')].filter(x => x !== id && world.players[x].position !== 'P')
      .sort((a, b) => merit(world, a) - merit(world, b))[0]
  return rival ? world.players[rival] : null
}

/** 내가 뛰는 캠프. 40인과 실력이 비슷한 AA·AAA(초청선수)는 메이저 캠프. FA·부상이면 null */
export function campOf(world: World): Level | null {
  const id = world.me.playerId, st = world.status[id], level = world.me.level
  if (world.me.retired || world.me.freeAgent || st.il || st.injury) return null
  if (level === 'MLB' || world.forty[world.me.teamId].includes(id)) return 'MLB'
  if (level !== 'AAA' && level !== 'AA') return level
  const rival = majorRival(world)
  return !rival || merit(world, world.me.playerId) + aflBonus(world) >= merit(world, rival.id) - OFFSEASON.inviteGap ? 'MLB' : level
}

/** 메이저 캠프 명단: 40인과 AAA·AA에서 잘하는 순의 초청선수. 내 선수는 campOf가 메이저일 때만 초청선수에 든다 */
export function campRoster(world: World): string[] {
  const id = world.me.playerId, team = world.me.teamId, forty = world.forty[team]
  const pool = (['AAA', 'AA'] as const).flatMap(l => world.clubs[clubKey(team, l)])
    .filter(x => x !== id && !forty.includes(x) && !world.status[x].injury)
    .sort((a, b) => merit(world, b, 'MLB') - merit(world, a, 'MLB') || (a < b ? -1 : 1))
  const invited = !forty.includes(id) && campOf(world) === 'MLB' ? [id] : []
  return [...forty, ...invited, ...pool.slice(0, OFFSEASON.invitees - invited.length)]
}

/** 캠프 첫 주: 지난 시즌의 피로와 등판 간격, 지난 캠프 기록을 지운다 */
export function openCamp(world: World): void {
  for (const st of Object.values(world.status)) { st.fatigue = 0; st.availableFromDay = -99; st.lastStartDay = st.lastPitchDay = -99 }
  delete world.me.spring
}

/** 이번 주에 하루씩 치르는 캠프 경기 수. 캠프 주가 아니거나 캠프에 못 가면 0 */
export function campDays(world: World): number {
  const week = world.offseasonWeek
  if (world.phase !== 'offseason' || week < OFFSEASON.camp - 1 || !campOf(world)) return 0
  return week === OFFSEASON.camp - 1 ? OFFSEASON.squadGames : OFFSEASON.springGames
}

/** 선수를 경기에 끼워 넣는다. 타자는 같은 포지션(없으면 DH) 자리에 선다 */
function withMe(side: TeamGameSide, p: Player, o: { bats: boolean; starts: boolean; relieves: boolean }): TeamGameSide {
  if (o.starts) return { ...side, startingPitcher: p }
  if (o.relieves) return withPlan({ ...side, bullpen: [p, ...side.bullpen.slice(0, -1)] })
  if (!o.bats) return side
  const same = side.lineup.findIndex(s => s.position === p.position)
  const at = Math.max(0, same >= 0 ? same : side.lineup.findIndex(s => s.position === 'DH'))
  return withPlan({ ...side, lineup: side.lineup.map((s, i) => (i === at ? { player: p, position: s.position } : s)) })
}

/** 청백전의 두 편: 캠프 선수와 바로 아래(루키는 위) 레벨 선수를 포지션별로 번갈아 나눈다 */
function squads(world: World, level: Level): [string[], string[]] {
  const at = LEVELS.indexOf(level), team = world.me.teamId
  const pool = [level, LEVELS[at === 0 ? 1 : at - 1]].flatMap(l => world.clubs[clubKey(team, l)]).filter(id => id !== world.me.playerId)
  const P = (id: string) => world.players[id]
  pool.sort((a, b) => P(a).position.localeCompare(P(b).position) || overall(P(b)) - overall(P(a)))
  return [pool.filter((_, i) => i % 2 === 0), pool.filter((_, i) => i % 2 === 1)]
}

function record(isP: boolean, s: StatLine): string {
  const { outs, r } = s.pitch
  return isP ? `${Math.floor(outs / 3)}${outs % 3 ? ` ${outs % 3}/3` : ''}이닝 ${r}실점` : `${s.bat.ab}타수 ${s.bat.h}안타 ${s.bat.hr}홈런`
}

/** 캠프 경기 하루치. 순위·정규 기록·피로·부상은 건드리지 않는다. 시범경기 기록만 me.spring에 쌓고 청백전은 보여 주기만 한다 */
export function playCampDay(world: World): { title: string; text: string } {
  const level = campOf(world)!, g = world.me.campDay ?? 0, squad = world.offseasonWeek === OFFSEASON.camp - 1
  if (world.offseasonWeek === OFFSEASON.camp && g === 0) openCamp(world)
  const id = world.me.playerId, p = me(world), team = world.me.teamId, day = world.dayIndex
  const rng = worldRng(world)
  const [mineIds, otherIds] = squad ? squads(world, level) : [world.clubs[clubKey(team, level)].filter(x => x !== id), []]
  const isP = p.position === 'P', starter = isP && rotationOf(world, [...mineIds, id]).some(q => q.id === id)
  const mine = withMe(buildSideFrom(world, mineIds, team, day), p, {
    bats: !isP && (squad || g % 2 === 0), // 시범경기에서 타자는 5경기 중 3경기 선발
    starts: starter && g === 0, relieves: isP && !starter,
  })
  const others = TEAMS.map(t => t.id).filter(t => t !== team)
  const opp = squad ? buildSideFrom(world, otherIds, team, day) : buildSide(world, others[Math.floor(rng.next() * others.length)], level, day)
  const home = g % 2 === 0
  const result = simulateGame({ home: home ? mine : opp, away: home ? opp : mine, weather: { ...INDOOR }, postseason: false }, rng)
  const today = emptyStat()
  const bat = result.batting[id], pitch = result.pitching[id]
  if (bat) addBatting(today.bat, bat)
  if (pitch) addPitching(today.pitch, pitch)
  const [runs, against] = home ? [result.homeRuns, result.awayRuns] : [result.awayRuns, result.homeRuns]
  const [us, them] = squad ? ['청팀', '백팀'] : [teamDisplayName(team, level), teamDisplayName(opp.teamId, level)]
  const lines = [`${us} ${runs} : ${against} ${them} (${runs > against ? '승' : runs < against ? '패' : '무'})`, `내 기록: ${bat || pitch ? record(isP, today) : '출전하지 않았습니다'}`]
  if (!squad) {
    const total = (world.me.spring ??= emptyStat())
    total.g += bat || pitch ? 1 : 0; addBatting(total.bat, today.bat); addPitching(total.pitch, today.pitch)
    lines.push(`누적: ${total.g}경기 ${record(isP, total)}`)
  }
  world.me.campDay = g + 1
  return { title: `${squad ? '청백전' : '시범경기'} ${g + 1}`, text: lines.join('\n') }
}

/** 남은 캠프 경기를 마저 치르고 다음 주를 위해 비운다 */
export function finishCampWeek(world: World): void {
  while ((world.me.campDay ?? 0) < campDays(world)) playCampDay(world)
  delete world.me.campDay
}

function withPlan(side: TeamGameSide): TeamGameSide {
  const players = new Map([...side.lineup.map(s => s.player), ...side.bench, ...side.bullpen].map(p => [p.id, p]))
  return { ...side, plan: defaultPlan({ lineupIds: side.lineup.map(s => s.player.id), benchIds: side.bench.map(p => p.id), availableRelieverIds: side.bullpen.map(p => p.id) }, players) }
}

/** AAA 선수가 메이저 캠프에서 상위 성적을 냈고 실력이 메이저 최약 주전 이상이면 개막 로스터 */
export function openingRoster(world: World): boolean {
  if (world.me.level !== 'AAA' || campOf(world) !== 'MLB' || !world.me.spring) return false
  const rival = majorRival(world)
  return (!rival || merit(world, world.me.playerId) >= merit(world, rival.id)) && springScore(me(world).position === 'P', world.me.spring) >= OFFSEASON.springTop
}
