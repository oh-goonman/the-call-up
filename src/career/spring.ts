import { physicsFor } from './env'
import { myPlayer, eventWeek } from './world'
import { aflBonus } from './afl'
import { LEVELS, TEAMS, teamDisplayName, type Level } from '../data/teams'
import { canPlayAt, simulateGame, type LineupSpot, type TeamGameSide } from '../sim/game'
import { defaultPlan } from '../sim/plan'
import type { Rng } from '../sim/rng'
import type { Player } from '../sim/types'
import { INDOOR } from '../sim/weather'
import { aiCampHurt, inGameHurt } from './day'
import { replaceable } from './freeagents'
import { buildSide, rotationOf } from './lineup'
import { hitterValue, overall, pitcherValue } from './overall'
import { futureMerit as merit } from './perf'
import { cutCampDay } from './spring-roster'
import { OFFSEASON } from './rules'
import { addBatting, addNews, addPitching, clubKey, emptyStat, worldRng, type CampState, type StatLine, type World } from './world'


/** 메이저에서 내가 밀어낼 자리: 같은 포지션(없으면 야수 전체)에서 가장 약한 선수 */
export function majorRival(world: World): Player | null {
  const id = world.me.playerId, team = world.me.teamId
  const rival = replaceable(world, team, myPlayer(world).position, 'MLB')
    ?? world.clubs[clubKey(team, 'MLB')].filter(x => x !== id && world.players[x].position !== 'P')
      .sort((a, b) => merit(world, a) - merit(world, b))[0]
  return rival ? world.players[rival] : null
}

/** 내가 뛰는 캠프. 40인과 실력이 비슷한 AA·AAA(초청선수)는 메이저 캠프. FA·부상이면 null */
export function campOf(world: World): Level | null {
  const st = world.status[world.me.playerId]
  return world.me.retired || world.me.freeAgent || st.il || st.injury || eventWeek(world) ? null : campSeat(world) // 대표팀에 간 주는 캠프에 없다
}

/** 몸 상태를 보지 않은 내 캠프 자리. 캠프 주 중간에 다쳐도 남은 경기를 치른다 */
function campSeat(world: World): Level {
  const id = world.me.playerId, level = world.me.level
  if (world.me.camp?.cut.includes(id)) return level === 'MLB' ? 'AAA' : level
  if (world.me.camp?.list.includes(id)) return 'MLB'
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
  delete world.me.camp
  campState(world)
}

/** 올 캠프. 그 뒤로 팀을 떠난 선수는 빼고, 새로 40인에 든 선수는 더한다. 내가 팀을 옮겼으면 새로 만든다 */
function campState(world: World): CampState {
  const team = world.me.teamId
  if (world.me.camp?.team !== team) delete world.me.camp
  const camp = (world.me.camp ??= { team, list: campRoster(world), cut: [], apps: {}, stats: {} })
  const org = new Set(LEVELS.flatMap(l => world.clubs[clubKey(team, l)]))
  camp.list = camp.list.filter(id => org.has(id)); camp.cut = camp.cut.filter(id => org.has(id))
  camp.list.push(...world.forty[team].filter(id => org.has(id) && !camp.list.includes(id) && !camp.cut.includes(id)))
  return camp
}

/** 이번 주에 하루씩 치르는 캠프 경기 수. 캠프 주가 아니거나 캠프에 못 가면 0 */
export function campDays(world: World): number {
  const week = world.offseasonWeek
  if (world.phase !== 'offseason' || week < OFFSEASON.camp - 1 || !campOf(world)) return 0
  return week === OFFSEASON.camp - 1 ? OFFSEASON.squadGames : OFFSEASON.springGames
}

/** 일정에 적는 이번 경기의 번호와 총 경기 수. 시범경기는 캠프 전체에서 센다 */
export function campGameNo(world: World): [no: number, total: number] {
  const g = (world.me.campDay ?? 0) + 1, week = world.offseasonWeek - OFFSEASON.camp
  return week < 0 ? [g, OFFSEASON.squadGames] : [week * OFFSEASON.springGames + g, (OFFSEASON.weeks - OFFSEASON.camp) * OFFSEASON.springGames]
}

/** 캠프 경기의 한 편: 적게 나온 선수부터 낸다. 선발은 선발진이 돌아가며, 구원은 1이닝씩, 벤치 타자는 6회에 들어간다 */
function campSide(world: World, ids: string[], teamId: string, apps: Record<string, number>): TeamGameSide {
  const able = ids.filter(id => !world.status[id].il && !world.status[id].injury)
  const fewest = (value: (p: Player) => number) => (a: Player, b: Player) => (apps[a.id] ?? 0) - (apps[b.id] ?? 0) || value(b) - value(a)
  const pitchers = able.map(id => world.players[id]).filter(p => p.position === 'P')
  const rotation = rotationOf(world, able).sort(fewest(pitcherValue))
  const startingPitcher = rotation[0] ?? pitchers[0]
  const bullpen = pitchers.filter(p => p !== startingPitcher && !rotation.includes(p)).sort(fewest(pitcherValue))
  const left = able.map(id => world.players[id]).filter(p => p.position !== 'P').sort(fewest(hitterValue))
  // 건강한 야수가 9명보다 적으면 다친 야수, 그래도 모자라면 불펜 투수로 채운다(정규 경기 라인업처럼). 없으면 빈자리로 경기가 멈췄다
  const spare = [...ids.filter(id => !able.includes(id)).map(id => world.players[id]).filter(p => p.position !== 'P'), ...bullpen.slice()]
  const lineup: LineupSpot[] = (['C', 'SS', 'CF', '2B', '3B', 'RF', 'LF', '1B', 'DH'] as const).map(position => {
    if (!left.length) { const p = spare.shift()!; bullpen.splice(bullpen.indexOf(p), bullpen.includes(p) ? 1 : 0); return { player: p, position } }
    const at = position === 'DH' ? 0 : left.findIndex(p => canPlayAt(p, position))
    return { player: left.splice(Math.max(0, at), 1)[0], position }
  })
  const players = new Map([...lineup.map(x => x.player), ...left, ...bullpen].map(p => [p.id, p]))
  const plan = defaultPlan({ lineupIds: lineup.map(x => x.player.id), benchIds: left.map(p => p.id), availableRelieverIds: bullpen.map(p => p.id) }, players)
  return { teamId, lineup, bench: left, startingPitcher, bullpen, plan }
}

/** 청백전의 두 편: 메이저는 캠프 명단, 마이너는 내 레벨과 바로 아래(루키는 위) 레벨 선수를 포지션별로 번갈아 나눈다 */
function squads(world: World, level: Level): [string[], string[]] {
  const at = LEVELS.indexOf(level), team = world.me.teamId
  const pool = level === 'MLB' ? [...campState(world).list]
    : [level, LEVELS[at === 0 ? 1 : at - 1]].flatMap(l => world.clubs[clubKey(team, l)])
  const P = (id: string) => world.players[id]
  pool.sort((a, b) => P(a).position.localeCompare(P(b).position) || overall(P(b)) - overall(P(a)))
  return [pool.filter((_, i) => i % 2 === 0), pool.filter((_, i) => i % 2 === 1)]
}

export function record(isP: boolean, s: StatLine): string {
  const { outs, r } = s.pitch
  return isP ? `${Math.floor(outs / 3)}${outs % 3 ? ` ${outs % 3}/3` : ''}이닝 ${r}실점` : `${s.bat.ab}타수 ${s.bat.h}안타 ${s.bat.hr}홈런`
}

/** 시범경기의 선발이 던지는 아웃 수: 청백전은 2이닝, 첫 2주는 2~3이닝, 그다음은 4~5이닝 */
const starterOuts = (world: World, rng: Rng): number => {
  const week = world.offseasonWeek - OFFSEASON.camp
  return week < 0 ? 6 : (week < 2 ? 6 : 12) + (rng.next() < 0.5 ? 0 : 3)
}

/** 캠프 경기 하나. 출전 수를 세고, 메이저 시범경기면 내 구단 선수의 성적을 남긴다 */
function campGame(world: World, level: Level, squad: boolean, rng: Rng) {
  const camp = campState(world), team = world.me.teamId, day = world.dayIndex
  const g = world.me.campDay ?? 0, home = g % 2 === 0
  const others = TEAMS.map(t => t.id).filter(t => t !== team)
  const [mineIds, otherIds] = squad ? squads(world, level) : [level === 'MLB' ? camp.list : [...new Set([...world.clubs[clubKey(team, level)], ...(camp.cut.includes(world.me.playerId) ? [world.me.playerId] : [])])], []]
  const mine = campSide(world, mineIds, team, camp.apps)
  const opp = squad ? campSide(world, otherIds, team, camp.apps) : buildSide(world, others[Math.floor(rng.next() * others.length)], level, day)
  // 부상은 내 구단만 굴린다
  const club = new Set(LEVELS.flatMap(l => world.clubs[clubKey(team, l)]))
  const roll = inGameHurt(world, day, 'camp', g, level, rng.getState())
  const hurt: typeof roll = (p, ...at) => {
    if (!club.has(p.id) || !roll(p, ...at)) return false
    world.status[p.id].injury!.camp = true
    return true
  }
  const result = simulateGame({ home: home ? mine : opp, away: home ? opp : mine, weather: { ...INDOOR }, postseason: false,
    exhibition: true, level, starterOuts: starterOuts(world, rng), hurt, ...physicsFor(level, (home ? mine : opp).teamId) }, rng)
  for (const id of squad ? [...mineIds, ...otherIds] : mineIds) {
    const bat = result.batting[id], pitch = result.pitching[id]
    if (!bat && !pitch) continue
    camp.apps[id] = (camp.apps[id] ?? 0) + 1
    if (squad || level !== 'MLB') continue
    const total = (camp.stats[id] ??= emptyStat())
    total.g++
    if (pitch) { addPitching(total.pitch, pitch); if (mine.startingPitcher.id === id) total.gs++ }
    if (bat) addBatting(total.bat, bat)
  }
  return { result, home, opp }
}

/** 캠프 경기 하루치. 순위·정규 기록·피로는 건드리지 않는다. 내 시범경기 기록은 me.spring에도 쌓고 청백전은 보여 주기만 한다.
 *  내가 마이너 캠프에 있어도 메이저 시범경기는 함께 치른다 */
export function playCampDay(world: World): { title: string; text: string; cutMe?: true } {
  const level = campSeat(world), g = world.me.campDay ?? 0, squad = world.offseasonWeek === OFFSEASON.camp - 1
  const [no] = campGameNo(world)
  if (world.offseasonWeek === OFFSEASON.camp && g === 0) openCamp(world)
  const id = world.me.playerId, team = world.me.teamId
  const rng = worldRng(world)
  const { result, home, opp } = campGame(world, level, squad, rng)
  if (!squad && level !== 'MLB') campGame(world, 'MLB', false, rng)
  const moves = squad ? { cut: [], recalled: [] } : cutCampDay(world)
  const today = emptyStat()
  const bat = result.batting[id], pitch = result.pitching[id]
  if (bat) addBatting(today.bat, bat)
  if (pitch) addPitching(today.pitch, pitch)
  const isP = myPlayer(world).position === 'P'
  const [runs, against] = home ? [result.homeRuns, result.awayRuns] : [result.awayRuns, result.homeRuns]
  const [us, them] = squad ? ['청팀', '백팀'] : [teamDisplayName(team, level), teamDisplayName(opp.teamId, level)]
  const lines = [`${us} ${runs} : ${against} ${them} (${runs > against ? '승' : runs < against ? '패' : '무'})`, `내 기록: ${bat || pitch ? record(isP, today) : '출전하지 않았습니다'}`]
  if (!squad) {
    const total = (world.me.spring ??= emptyStat())
    total.g += bat || pitch ? 1 : 0; addBatting(total.bat, today.bat); addPitching(total.pitch, today.pitch)
    lines.push(`누적: ${total.g}경기 ${record(isP, total)}`)
  }
  const names = (ids: string[]) => ids.map(x => world.players[x].name).join(', ')
  if (moves.cut.length) lines.push(`말소: ${names(moves.cut)}`)
  if (moves.recalled.length) lines.push(`호출: ${names(moves.recalled)}`)
  world.me.campDay = g + 1
  const cutMe = moves.cut.includes(id)
  if (cutMe) addNews(world, '메이저 캠프에서 말소돼 마이너 캠프로 갑니다', 'mine')
  return { title: `${squad ? '청백전' : '시범경기'} ${no}`, text: lines.join('\n'), ...(cutMe && { cutMe }) }
}

/** 캠프에서 다친 선수는 캠프 한 주마다 7일씩 낫는다(비시즌에는 날짜가 따로 흐르지 않는다) */
function healCamp(world: World): void {
  for (const [id, st] of Object.entries(world.status)) {
    if (!st.injury?.camp) continue
    if (st.injury.fresh) { delete st.injury.fresh; continue } // 이번 주에 알린 부상은 다음 캠프 주부터 낫는다
    const record = id === world.me.playerId ? world.me.injuries?.at(-1) : undefined
    if (record?.open) record.days += Math.min(7, st.injury.daysLeft)
    st.injury.daysLeft -= 7
    if (st.injury.daysLeft <= 0) st.injury = null
  }
}

/** 남은 캠프 경기를 마저 치르고 다음 주를 위해 비운다 */
export function finishCampWeek(world: World): void {
  // 내가 캠프에 못 가도(FA·부상) 메이저 시범경기와 말소는 치른다
  if (!campOf(world) && world.phase === 'offseason' && world.offseasonWeek >= OFFSEASON.camp) {
    for (let g = 0; g < OFFSEASON.springGames; g++) { world.me.campDay = g; campGame(world, 'MLB', false, worldRng(world)); cutCampDay(world) }
  }
  while ((world.me.campDay ?? 0) < campDays(world)) playCampDay(world)
  delete world.me.campDay
  if (world.phase === 'offseason' && world.offseasonWeek >= OFFSEASON.camp - 1) { aiCampHurt(world); healCamp(world) }
}
