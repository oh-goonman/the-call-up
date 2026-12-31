import { recoveryMult, wearDay, wearPitch, wearRisk } from './wear'
import { freshness } from '../sim/familiarity'
import { trainRisk } from './coach-effect'
import { absDay } from './form'
import { adjustForStarter } from './platoon-order'
import { merit, recordRecent } from './perf'
import { TEAMS, type Level } from '../data/teams'
import { simulateGame, type BattingLine, type GameInput, type GameResult, type PitchingLine, type TeamGameSide } from '../sim/game'
import type { InjurySpec } from './world'
import { LEVEL_MEAN } from './generate'
import { AI_DAILY_RISK, AI_INJURY_SCALE, GAME_SKILL_CAP, GAME_SKILL_GAIN, CAMP_AI_RISK, INJURY_SHARE, MINOR_STARTER, TALK } from './rules'
import { batValue, pitchValue } from './awards'
import { envFor, physicsFor } from './env'
import { gainPosSkill } from './training'
import type { FieldPosition } from '../sim/types'
import type { Weather } from '../sim/weather'
import { createRng, hashSeed, type Rng } from '../sim/rng'
import { applyManagerCall, buildSide, keepLineup, preparedForB2b, restReason, restoreSide, type ManagerCall, type SideSnapshot } from './lineup'
import { injuryRisk } from './medical'
import { PITCHER_STYLES } from '../sim/styles'
import { injuryMult } from '../sim/repertoire'
import { scarOf } from './injury-scar'
import { recordPitches } from './pitch-stat'
import { afterCauses, campCauses, howText, inGameCauses, trainingCauses, type Causes } from './injury-cause'
import type { PitchType } from '../sim/repertoire'
import { recordPa } from './slump'
import { recordScout } from './scout'
import { MINOR_DOUBLEHEADER_INNINGS, SEPTEMBER, TRAVEL_FATIGUE, TRAVEL_MIN_HOURS } from './rules'
import { levelBaselines } from './metrics'
import { bigGameBoost } from './big-game'
import { minorGames, recordMinor, snapshotHalf, type MinorSeries } from './minor-post'
import { findMakeupDay, stopInning, travelHours, weatherFor, type ScheduledGame } from './schedule'
import { enterLevel } from './level-stats'
import { lineOf, rehabDown, startRehab, tickRehab } from './rehab'
import { accrueDay } from './roster'
import { streakOf, updateForm } from './streak'
import { INJURY_FX, conditionDelta, midpointDays, gameFatigue, penStreak, pitcherRest, rollInjury, type InjuryMoment } from './status'
import { addBatting, addFld, addNews, addPitching, clubKey, emptyStat, worldRng, type ClubKey, type MyAction, type World, type SeasonLine } from './world'
import { clamp } from '../util'

export type MyGameReport = {
  allStar?: 'home' | 'away' // 올스타전: 내 리그 쪽. home·away는 'NL'·'AL'
  rehab?: true           // 재활 경기: 시즌 기록에 넣지 않는다
  post?: true            // 포스트시즌 경기: 정규시즌 기록에 넣지 않는다
  level: Level; home: string; away: string; homeRuns: number; awayRuns: number; innings: number
  weather: Weather; postponed: boolean; played: boolean   // played: 내 선수가 출전
  scheduled?: number; halted?: GameResult['halted']       // 정규 이닝, 비로 멈췄는지
  venue?: string          // 대회(AFL·국가대표) 구장 이름
  bat: BattingLine | null; pitch: PitchingLine | null
  staffs?: Staffs       // 양 팀에서 던진 투수의 기록(던진 순서)
} & MySpot
type Staffs = Record<'away' | 'home', { name: string; line: PitchingLine; mine?: true }[]>

/** 경기에서 던진 투수를 팀별로 나눈다. 이름은 대회 임시 선수가 지워져도 남게 함께 담는다 */
export function staffsOf(world: World, result: GameResult, home: TeamGameSide, away: TeamGameSide): Staffs {
  const of = (side: TeamGameSide) => {
    const ids = new Set([side.startingPitcher, ...side.bullpen, ...side.bench, ...side.lineup.map(x => x.player)].map(p => p.id))
    return Object.entries(result.pitching).filter(([id]) => ids.has(id)).map(([id, line]) => ({ name: world.players[id]?.name ?? id, line, ...(id === world.me.playerId && { mine: true as const }) }))
  }
  return { away: of(away), home: of(home) }
}
/** 내 선수의 선발 여부, 타순(1~9), 투수 보직, 경기 전 부상·IL 여부 */
type MySpot = { started: boolean; slot: number | null; why?: string; pos?: FieldPosition | 'DH'; role: 'SP' | 'RP' | null; unavailable: boolean; vs?: 'L' | 'R'; best?: true; rest?: true }   // vs: 상대 선발 투수의 손, best: 이긴 경기의 팀 내 수훈 선수
export type DayReport = { dayIndex: number; games: number; postponed: number; myGame: MyGameReport | null; myGame2?: MyGameReport; myInjury: InjurySpec | null; myRecovered: boolean
  display?: true }   // MLB 포스트시즌: 결과를 보여 주기만 한다(미디어·신뢰·휴식 판정에 쓰지 않는다)

const sidePlayers = (s: TeamGameSide) => [...s.lineup.map(x => x.player), ...s.bench, s.startingPitcher, ...s.bullpen]
export const appeared = (r: GameResult) => new Set([...Object.keys(r.batting), ...Object.keys(r.pitching)])

function enoughPlayers(world: World, teamId: string, level: Level): boolean {
  const ids = world.clubs[clubKey(teamId, level)]
  const p = ids.filter(id => world.players[id].position === 'P').length
  return p >= 1 && ids.length - p >= 9
}

/** 내 기록을 지금 구단·그 경기 레벨의 줄에 더한다. */
function addSplit(world: World, splits: SeasonLine[], level: Level, result: GameResult, starters: Set<string>, counted = false): void {
  const { playerId: id, teamId } = world.me
  if (!appeared(result).has(id)) return
  let s = splits.find(x => x.year === world.year && x.teamId === teamId && x.level === level)
  if (!s) splits.push(s = { year: world.year, teamId, level, stat: emptyStat() })
  if (!counted) { s.stat.g++; if (starters.has(id)) s.stat.gs++ }
  if (result.batting[id]) addBatting(s.stat.bat, result.batting[id])
  if (result.pitching[id]) addPitching(s.stat.pitch, result.pitching[id])
  if (result.fielding?.[id]) addFld(s.stat, result.fielding[id])
  s.stat.field += result.fieldingChances[id] ?? 0
}

/** 다칠 확률의 배수: 내 선수의 몸 상태(AI 선수는 AI_INJURY_SCALE)와 투구 스타일 */
function riskOf(world: World, id: string, day: number, pitching: boolean): number {
  const styles = pitching ? world.players[id].pitchStyles : undefined
  return (id === world.me.playerId ? injuryRisk(world, day) : AI_INJURY_SCALE) * (pitching ? injuryMult(world.players[id]) : 1) * ((styles && PITCHER_STYLES.s1[styles.s1].injury) || 1)
}

/** 다치지 않은 선수에게 부상을 굴려 붙인다. 다쳤으면 true */
function injure(world: World, rng: Rng, id: string, where: string, o: { moment: InjuryMoment; pitches: number; risk: number; causes: Causes | (() => Causes) }): boolean {
  const st = world.status[id]
  if (st.injury) return false
  const now = absDay(world), recent = (st.hist ?? []).filter(h => now - h.day <= 365)
  const prone = INJURY_FX.recur && recent.some(h => h.major)   // 큰 부상을 겪은 몸은 조금 더 다치기 쉽다
  const spec = rollInjury(rng, { ...o, risk: o.risk * (prone ? 1.2 : 1) * wearRisk(st), pitcher: world.players[id].position === 'P', fatigue: st.fatigue, recent })
  if (!spec) return false
  if (spec.part) st.hist = [...recent, { part: spec.part, day: now, major: spec.severity === 'major' }].slice(-6)
  st.injury = { name: spec.name, daysLeft: midpointDays(spec), spec, how: howText(where, spec.cause) }
  if (id === world.me.playerId && spec.cause?.startsWith('pitch:')) (world.me.pitchHurt ??= []).push({ year: world.year, type: spec.cause.slice(6) as PitchType }) // 그 구종을 던지다 다친 부상
  return true
}

/** 훈련 중 부상(내 선수만, 휴식은 없다). 월드 RNG를 쓰지 않는다. */
export function trainingHurt(world: World, action: MyAction, day: number): void {
  const id = world.me.playerId
  if (action.kind === 'rest') return
  const label = { batting: '타격', fielding: '수비', conditioning: '체력', pitching: '투구', allround: '종합' }[action.kind]
  const rng = createRng(hashSeed(world.seed, 'trainhurt', world.year, day))
  injure(world, rng, id, `${label} 훈련`, { moment: 'training', pitches: 0, risk: INJURY_SHARE.training * injuryRisk(world) * trainRisk(world), causes: trainingCauses(world.players[id], action.kind) })
}

/** key는 그 경기의 난수 상태라 같은 날 두 경기가 같은 결과를 내지 않는다.
 * 경기 중 부상: 타석마다 굴린다. 타석당 투구 수는 20배 해 넣고, 나누는 수(타자 2.3, 투수 12)는 시즌 부상 수가 경기 뒤에만 굴리던 때와 같아지게 실측으로 정했다 */
export function inGameHurt(world: World, day: number, ...key: (string | number)[]): NonNullable<GameInput['hurt']> {
  const rng = createRng(hashSeed(world.seed, 'gamehurt', world.year, day, ...key))
  return (p, pitching, pitches, inning, onBase, ev) => {
    const share = p.id === world.me.playerId ? INJURY_SHARE.game : INJURY_SHARE.aiGame
    return injure(world, rng, p.id, `${inning}회`,
      { moment: 'game', pitches: pitches * 20, risk: riskOf(world, p.id, day, pitching) * share / (pitching ? 12 : 2.3), causes: () => inGameCauses(p, pitching, onBase, world.status[p.id].fatigue, ev) })
  }
}

/** 다른 구단의 캠프 부상. 그 구단들은 시범경기를 치르지 않아 캠프 한 주에 한 번 메이저·AAA 선수를 굴린다. 월드 RNG를 쓰지 않는다 */
export function aiCampHurt(world: World): void {
  for (const t of TEAMS) {
    if (t.id === world.me.teamId) continue
    const rng = createRng(hashSeed(world.seed, 'camphurt', world.year, world.offseasonWeek, t.id))
    for (const id of [...world.clubs[clubKey(t.id, 'MLB')], ...world.clubs[clubKey(t.id, 'AAA')]])
      if (injure(world, rng, id, '스프링캠프', { moment: 'game', pitches: 0, risk: CAMP_AI_RISK, causes: campCauses(world.players[id]) })) world.status[id].injury!.camp = true
  }
}

/** 정규시즌 하루: 구단에 속한 AI 선수 전원이 출전과 상관없이 다칠 수 있다(연습·몸 관리). 월드 RNG를 쓰지 않는다 */
export function aiDailyHurt(world: World, day: number): void {
  if (world.phase !== 'season') return
  const rng = createRng(hashSeed(world.seed, 'aidaily', world.year, day))
  for (const ids of Object.values(world.clubs)) for (const id of ids) {
    if (id === world.me.playerId || world.status[id].injury) continue
    injure(world, rng, id, '훈련 중', { moment: 'training', pitches: 0, risk: AI_DAILY_RISK, causes: [['load', 1], ['sprint', 0.5], ['swing', 0.3]] })
  }
}

/** 경기에 나온 선수의 피로·등판 가능일·부상을 반영한다. */
export function afterGame(world: World, result: GameResult, starterPitchers: Set<string>, day: number, rng: Rng): void {
  for (const id of appeared(result)) {
    const st = world.status[id]
    const pitches = result.pitching[id]?.pitches ?? 0
    const pitcher = id in result.pitching
    st.fatigue = clamp(st.fatigue + gameFatigue(result.batting[id], result.pitching[id]), 0, 100)
    if (pitcher) {
      wearPitch(st, pitches)
      st.availableFromDay = day + pitcherRest(pitches, starterPitchers.has(id))
      if (starterPitchers.has(id)) st.lastStartDay = day
      st.streak = penStreak(st, day) + 1
      st.lastPitchDay = day
    }
    const share = id === world.me.playerId ? INJURY_SHARE.after : INJURY_SHARE.aiAfter
    injure(world, rng, id, '경기 후', { moment: 'after', pitches, risk: riskOf(world, id, day, pitcher) * share, causes: afterCauses(world.players[id], result.batting[id], pitches, result.fieldingChances[id] ?? 0, st.fatigue) })
  }
}

/** 한 경기의 활약 점수. 올스타전 MVP 계산과 달리 타격을 키우고(투구 점수와 크기를 맞춘다) 세이브를 더한다 */
function gameScore(r: GameResult, id: string): number {
  const bat = r.batting[id], pitch = r.pitching[id]
  return (bat ? batValue(bat) * TALK.hitScore : 0) + (pitch ? pitchValue(pitch) * 0.8 + pitch.sv * TALK.saveScore : 0)
}

/** 이긴 경기에서 팀 내 점수가 가장 높은가(동점 포함). 점수가 0 이하면 아니다 */
export function teamBest(side: TeamGameSide, result: GameResult, id: string, won: boolean): boolean {
  const ids = sidePlayers(side).map(p => p.id), mine = gameScore(result, id)
  return won && mine > 0 && ids.every(x => gameScore(result, x) <= mine)
}

/** 그 경기에서 내 선수의 자리. unavailable은 경기 전에 본 값을 받는다(경기 중에 다칠 수 있다). */
export function mySpot(world: World, side: TeamGameSide, result: GameResult, unavailable: boolean, won: boolean, foe?: TeamGameSide): MySpot {
  const id = world.me.playerId
  const i = side.lineup.findIndex(s => s.player.id === id), sp = side.startingPitcher.id === id
  return {
    ...(teamBest(side, result, id, won) && { best: true as const }),
    started: i >= 0 || sp, slot: i >= 0 ? i + 1 : null, ...(i >= 0 && { pos: side.lineup[i].position }), ...(side.lineup[i]?.why && { why: side.lineup[i].why }), unavailable, ...(foe && i >= 0 && { vs: foe.startingPitcher.throws }),
    role: world.players[id].position !== 'P' ? null : sp ? 'SP' : id in result.pitching ? 'RP' : null,
  }
}

/** 시험용: 치른 경기를 모두 지켜본다(기록 검사기). 평소에는 비어 있다 */
export const gameWatch: { fn?: (result: GameResult, home: TeamGameSide, away: TeamGameSide, g: ScheduledGame) => void } = {}

const boostOf = (world: World, g: ScheduledGame, postseason: boolean) => { const amount = bigGameBoost(world, g, postseason); return amount ? { id: world.me.playerId, amount } : undefined }

/** 경기 한 번을 시뮬레이션하고 기록·피로·부상을 반영한다. 우천 판정은 호출한 쪽이 한다. */
export function playScheduledGame(world: World, g: ScheduledGame, day: number, o: { makeup: boolean; postseason: boolean; call?: ManagerCall; mySide?: SideSnapshot; planned?: SideSnapshot; innings?: number; stopAfter?: number }): { result: GameResult; weather: Weather; mine: MySpot; staffs?: Staffs } | null {
  if (!enoughPlayers(world, g.home, g.level) || !enoughPlayers(world, g.away, g.level)) return null
  const rng = worldRng(world)
  const side = (teamId: string): TeamGameSide => {
    if (teamId !== world.me.teamId) return buildSide(world, teamId, g.level, day)
    const saved = o.mySide?.teamId === teamId ? restoreSide(world, o.mySide) : null
    const ids = world.clubs[clubKey(teamId, g.level)] // 아침 이후 레벨이 바뀌었으면 사본을 버린다
    const usable = saved !== null && sidePlayers(saved).every(p => ids.includes(p.id))
    const hurt = usable && sidePlayers(saved).some(p => world.status[p.id].injury)
    if (usable && !hurt) return saved // 사본에는 감독 결정이 이미 들어 있다
    const built = buildSide(world, teamId, g.level, day)
    const called = o.call ? applyManagerCall(world, built, day, o.call) : built
    // 아침 발표 뒤에 (훈련 중) 다친 선수가 있으면 그 자리만 바꾼다
    const planned = hurt ? o.mySide! : o.planned
    return planned?.teamId === teamId ? keepLineup(world, called, planned) : called
  }
  const home0 = side(g.home), away0 = side(g.away)
  // 상대 선발이 정해진 뒤의 상성 조정. 내 팀은 아침에 이미 했고(사본·계획) 그 안내와 경기가 같아야 하니 다시 하지 않는다
  const prepared = (t: string) => t === world.me.teamId && (o.mySide?.teamId === t || o.planned?.teamId === t)
  const home = prepared(g.home) ? home0 : adjustForStarter(world, home0, away0.startingPitcher), away = prepared(g.away) ? away0 : adjustForStarter(world, away0, home0.startingPitcher)
  const myStatus = world.status[world.me.playerId] // 경기 전에 본다: 경기 중에 다칠 수 있다
  const unavailable = myStatus.injury !== null || myStatus.il !== null
  // 체력 안배·정기 휴식으로 빠지는 날인지도 경기 전에 본다(경기 뒤에는 피로와 기록이 달라진다)
  const me = world.players[world.me.playerId]
  const resting = isMine(world, g) && me.position !== 'P' && restReason(world, world.clubs[clubKey(world.me.teamId, g.level)], me, day) !== null
  const condition: Record<string, number> = {}, streak: Record<string, number> = {}, pressure: Record<string, number> = {}, consec: Record<string, number> = {}, fresh: Record<string, number> = {}, idle: Record<string, number> = {}, unrested: Record<string, true> = {}
  for (const p of [...sidePlayers(home), ...sidePlayers(away)]) {
    const st = world.status[p.id]
    condition[p.id] = conditionDelta(st.fatigue, st.adaptDays)
    streak[p.id] = streakOf(st)
    if (st.press) pressure[p.id] = st.press
    if (g.level === 'MLB') { const f = freshness(st, p.position === 'P'); if (f > 0) fresh[p.id] = f }   // 메이저 새 얼굴
    consec[p.id] = Math.max(0, penStreak(st, day) - (p.id === world.me.playerId && preparedForB2b(world, day) ? 1 : 0)) // 연투에 대비한 투수는 하루 덜 던진 것으로 본다
    if (p.position === 'P' && (st.availableFromDay > day || penStreak(st, day) >= 3)) unrested[p.id] = true // 불펜이 얇아 대기만 하는 투수
    if (p.position === 'P') idle[p.id] = st.lastPitchDay === undefined || st.lastPitchDay > day ? day : day - st.lastPitchDay - 1 // 올해 아직 안 던졌으면 개막부터 센다
  }
  const weather = weatherFor(world.seed, world.year, day, g, o.makeup, world.calendar)
  const before = g.resume && new Set(g.resume.appeared) // 이어하기: 앞부분에 이미 나온 선수는 경기 수를 다시 세지 않는다
  const result = simulateGame({ home, away, weather, postseason: o.postseason, condition, streak, pressure, fresh, consec, unrested, ...(!o.postseason && { idle }), starterScale: g.level === 'MLB' ? undefined : MINOR_STARTER,
    running: g.level === 'MLB' ? undefined : { speed: LEVEL_MEAN[g.level] }, env: envFor(world.seed, world.year, g.level, g.home), ...physicsFor(g.level, g.home), innings: g.resume?.innings ?? o.innings,
    stopAfter: o.stopAfter, resume: g.resume, boost: boostOf(world, g, o.postseason), hurt: inGameHurt(world, day, rng.getState()),
    pitchLogFor: world.me.playerId }, rng)
  gameWatch.fn?.(result, home, away, g)
  recordPitches(world, result.pitchLog); recordPa(world, result.paLog, g.level)
  if (!o.postseason) recordScout(world, result, { home: g.home, away: g.away, level: g.level, weather }) // 분석 화면은 정규시즌 성적과 맞춘다

  const starters = new Set([...home.lineup, ...away.lineup].map(s => s.player.id).concat(home.startingPitcher.id, away.startingPitcher.id))
  // 오프너는 선발 자리에서 던졌어도 구원으로 쉰다(선발 등판 간격을 두지 않는다)
  const starterPitchers = new Set([home, away].filter(s => s.plan.openerId !== s.startingPitcher.id).map(s => s.startingPitcher.id))
  updateForm(world, result, starterPitchers) // 평소 성적과 견주므로 시즌 기록에 더하기 전에
  if (o.postseason) addSplit(world, (world.me.postSplits ??= []), g.level, result, starters)
  if (!o.postseason) {
    for (const id of appeared(result)) if (!world.status[id].rehab) { enterLevel(world, id, g.level); recordRecent(world, id, result, starters.has(id)) }
    for (const id of appeared(result)) if (!before?.has(id)) { const s = lineOf(world, id); s.g++; if (starters.has(id) && !g.resume) s.gs++ }
    for (const [id, l] of Object.entries(result.batting)) addBatting(lineOf(world, id).bat, l)
    for (const [id, l] of Object.entries(result.pitching)) addPitching(lineOf(world, id).pitch, l)
    for (const [id, n] of Object.entries(result.fieldingChances)) lineOf(world, id).field += n
    for (const [id, byPos] of Object.entries(result.fielding ?? {})) addFld(lineOf(world, id), byPos)
    if (g.level === 'MLB') { // 신인 자격에 쓰는 메이저 타수·아웃
      for (const [id, l] of Object.entries(result.batting)) world.status[id].seasonMlbAb = (world.status[id].seasonMlbAb ?? 0) + l.ab
      for (const [id, l] of Object.entries(result.pitching)) world.status[id].seasonMlbOuts = (world.status[id].seasonMlbOuts ?? 0) + l.outs
    }
    if (!world.status[world.me.playerId].rehab) addSplit(world, (world.me.splits ??= []), g.level, result, starters, before?.has(world.me.playerId))
  }
  if (!o.postseason && result.halted !== 'suspended') {
    const hk = clubKey(g.home, g.level), ak = clubKey(g.away, g.level)
    const hs = world.standings[hk], as = world.standings[ak]
    hs.rs += result.homeRuns; hs.ra += result.awayRuns; as.rs += result.awayRuns; as.ra += result.homeRuns
    const homeWon = result.homeRuns > result.awayRuns
    if (homeWon) { hs.w++; as.l++ } else { as.w++; hs.l++ }
    hs.last = ((hs.last ?? '') + (homeWon ? 'W' : 'L')).slice(-10); as.last = ((as.last ?? '') + (homeWon ? 'L' : 'W')).slice(-10)
  }
  if (!o.postseason && g.resume && result.halted !== 'suspended')
    for (const [id, k] of [[result.winnerId, 'w'], [result.loserId, 'l']] as const) if (id && !(id in result.pitching) && world.players[id]) lineOf(world, id).pitch[k]++
  afterGame(world, result, starterPitchers, day, rng)
  if (result.great.includes(world.me.playerId)) addNews(world, '호수비를 펼쳤습니다')
  const atHome = g.home === world.me.teamId
  const won = result.halted !== 'suspended' && (atHome ? result.homeRuns > result.awayRuns : result.awayRuns > result.homeRuns)
  const spot = mySpot(world, atHome ? home : away, result, unavailable, won, atHome ? away : home)
  const mine = resting && !spot.started && !unavailable ? { ...spot, rest: true as const } : spot
  // 선발로 선 자리는 뛰면서 익는다. 이어하기 경기는 이미 센 것이라 뺀다
  if (mine.pos && mine.pos !== 'DH' && !g.resume && (world.players[world.me.playerId].posSkill?.[mine.pos] ?? GAME_SKILL_CAP) < GAME_SKILL_CAP) gainPosSkill(world, mine.pos, GAME_SKILL_GAIN)
  if (o.postseason && isMine(world, g) && result.halted !== 'suspended') recordPost(world, g, day, result, mine)
  return { result, weather, mine, staffs: isMine(world, g) ? staffsOf(world, result, home, away) : undefined }
}

function recordPost(world: World, g: ScheduledGame, day: number, r: GameResult, mine: MySpot): void {
  const { playerId: id, teamId } = world.me, home = g.home === teamId, played = appeared(r).has(id)
  world.me.postLog = [...(world.me.postLog ?? []).filter(e => e.y === world.year), {
    y: world.year, d: day, club: clubKey(teamId, g.level), opp: home ? g.away : g.home, home, ...(mine.unavailable && !played && { out: true as const }),
    score: home ? [r.homeRuns, r.awayRuns] : [r.awayRuns, r.homeRuns], played, started: mine.started, slot: mine.slot, role: mine.role,
    ...(mine.pos && { pos: mine.pos }), ...(mine.vs && { vs: mine.vs }), bat: r.batting[id] ?? null, pitch: r.pitching[id] ?? null,
  }]
}

/** 치른 내 경기 기록에서 어느 경기든 같은 부분(점수, 이닝, 내 기록, 양 팀 투수 기록) */
export const boxOf = (r: GameResult, id: string, staffs?: Staffs) => ({
  homeRuns: r.homeRuns, awayRuns: r.awayRuns, innings: r.innings,
  postponed: false, played: appeared(r).has(id), bat: r.batting[id] ?? null, pitch: r.pitching[id] ?? null, ...(staffs && { staffs }),
})

/** 치른 내 경기의 하루 기록 */
export function myReport(world: World, g: ScheduledGame, out: NonNullable<ReturnType<typeof playScheduledGame>>, scheduled: number, post: boolean): MyGameReport {
  const id = world.me.playerId, r = out.result
  return {
    level: g.level, home: g.home, away: g.away, weather: out.weather,
    ...boxOf(r, id, out.staffs), ...out.mine,
    scheduled, ...(world.status[id].rehab && { rehab: true as const }), ...(r.halted && { halted: r.halted }), ...(post && { post: true as const }),
  }
}

/** 비로 밀린 내 경기 */
export const rainReport = (g: ScheduledGame, weather: Weather): MyGameReport => ({ level: g.level, home: g.home, away: g.away, homeRuns: 0, awayRuns: 0, innings: 0, weather, postponed: true, played: false, bat: null, pitch: null,
  started: false, slot: null, role: null, unavailable: false })

/** 시즌이 끝날 때까지 남은 마이너 시리즈(비로 밀린 경우)를 마저 치른다. 비는 따지지 않는다 */
export function finishMinorPost(world: World): void {
  for (let i = 0; i < 10; i++) for (const { s, g } of minorGames(world)) {
    const out = playScheduledGame(world, g, world.dayIndex, { makeup: false, postseason: true })
    if (out) recordMinor(world, s, out.result.homeRuns > out.result.awayRuns)
  }
}

/** 하루를 마무리한다: 쉰 선수 피로 회복, 부상 일수 감소, 적응 일수 감소. 내 선수가 부상에서 회복했는지 돌려준다. */
export function endOfDay(world: World, playedIds: Set<string>, ids = Object.keys(world.status)): { myRecovered: boolean } {
  let myRecovered = false
  for (const id of ids) {
    const st = world.status[id]
    wearDay(st, playedIds.has(id))   // 회복 전의 그날 피로로
    if (!playedIds.has(id)) st.fatigue = clamp(st.fatigue - 25 * recoveryMult(st), 0, 100)
    tickRehab(world, st)
    if (st.injury) {
      const record = id === world.me.playerId ? world.me.injuries?.at(-1) : undefined
      if (record?.open) record.days++
      st.injury.daysLeft--
      if (st.injury.daysLeft <= 0) { if (st.injury.long) startRehab(world, id); const scar = scarOf(world, id, st.injury.spec); if (scar && record) record.scar = scar; st.injury = null; st.returnDay = absDay(world); if (id === world.me.playerId) myRecovered = true }
    }
    if (st.adaptDays > 0) st.adaptDays--
  }
  return { myRecovered }
}

/** 재편성할 날: findMakeupDay가 고른 날에 두 팀 중 하나가 이미 2경기면 다음 후보로 넘어간다(하루 3경기 방지). */
function makeupDayFor(world: World, day: number, g: ScheduledGame, makeups = world.makeups): number | null {
  const load = (d: number) => {
    const n = { [g.home]: 0, [g.away]: 0 }
    for (const x of [...world.schedule[d].games, ...(makeups[d] ?? [])])
      if (x.level === g.level) for (const t of [x.home, x.away]) if (t in n) n[t]++
    return Math.max(n[g.home], n[g.away])
  }
  for (let from = day; ;) {
    const to = findMakeupDay(world.schedule, from, g, world.calendar)
    if (to === null || load(to) < 2) return to
    from = to
  }
}

/** 달력 2 이전 저장용: 치른 순연 경기는 지워졌지만 날씨가 정해져 있어 같은 답이 나온다. 키는 다시 치른 날 */
export function pastRainouts(world: World, level: Level, before: number): { makeups: Record<number, ScheduledGame[]> } {
  const makeups: Record<number, ScheduledGame[]> = {}
  world.schedule.slice(0, before).forEach((d, day) => {
    for (const g of d.games) {
      if (g.level !== level || !weatherFor(world.seed, world.year, day, g, false, world.calendar).rain) continue
      const to = makeupDayFor(world, day, g, makeups)
      if (to !== null) (makeups[to] ??= []).push(g)
    }
  })
  return { makeups }
}

/** 메이저 더블헤더 날(8월까지): 40인 명단의 AAA 선수 한 명을 하루만 올린다. 되돌리는 함수와 올린 선수(팀 → id)를 돌려준다.
 *  picked를 주면 다시 고르지 않고 그 선수를 올린다(더블헤더 2차전: 1차전 등판으로 고르는 순서가 바뀌면 안 된다).
 *  shortcut: 내 선수는 올리지 않는다(하루짜리 콜업의 화면·통보가 필요해지면 다룬다) */
function addExtraMen(world: World, day: number, games: ScheduledGame[], picked?: Record<string, string>): { back: () => void; picked: Record<string, string> } {
  const out: Record<string, string> = {}
  const month = world.schedule[day]?.month
  if (!picked && (month === undefined || month >= SEPTEMBER)) return { back: () => {}, picked: out }
  const count: Record<string, number> = {}
  for (const g of games) if (g.level === 'MLB') for (const t of [g.home, g.away]) count[t] = (count[t] ?? 0) + 1
  const saved: [ClubKey, string[]][] = []
  for (const team of picked ? Object.keys(picked) : Object.keys(count).filter(t => count[t] > 1)) {
    const mlb = clubKey(team, 'MLB'), aaa = clubKey(team, 'AAA'), forty = new Set(world.forty[team])
    const ready = (id: string) => world.status[id].availableFromDay <= day
    const extra = picked ? world.clubs[aaa].find(id => id === picked[team]) : world.clubs[aaa]
      .filter(id => id !== world.me.playerId && forty.has(id) && !world.status[id].injury && world.status[id].il === null && !world.status[id].rehab)
      .sort((a, b) => Number(world.players[b].position === 'P') - Number(world.players[a].position === 'P') || Number(ready(b)) - Number(ready(a)) || merit(world, b,
        'MLB') - merit(world, a, 'MLB'))[0]
    if (!extra) continue
    out[team] = extra
    saved.push([mlb, world.clubs[mlb]], [aaa, world.clubs[aaa]])
    world.clubs[mlb] = [...world.clubs[mlb], extra]
    world.clubs[aaa] = world.clubs[aaa].filter(id => id !== extra)
  }
  return { back: () => { for (const [key, ids] of saved.reverse()) world.clubs[key] = ids }, picked: out }
}

type PlayOpts = { call?: ManagerCall; mySide?: SideSnapshot; mySide2?: SideSnapshot }
/** 그날 치를(또는 비로 밀릴) 경기를 치르는 순서대로. 순연·이어하기 경기가 먼저다 */
type Step = { g: ScheduledGame; makeup: boolean; weather?: Weather }
const rained = (s: Step) => !s.makeup && !!s.weather?.rain
/** 하루를 치르는 동안의 상태 */
type DayRun = { day: number; o: PlayOpts; report: DayReport; played: Set<string>; twice: Record<string, number>; nth: number; hurt: boolean; sendBack: () => void; rehabBack: () => void }

/**
 * 더블헤더 1차전을 치르고 멈춘 하루(저장된다). 2차전부터 이어서 치른다.
 * 그날 경기는 늘 같은 순서로 치르고 내 2차전 바로 앞에서만 멈추므로, 멈췄다 이어 치러도 한 번에 치른 하루와 같다.
 * 멈춘 동안 추가 인원·재활 선수는 제자리에 돌려 두고(extra로 같은 선수를 다시 올린다) played는 그날 뛴 선수다.
 */
export type Midday = { day: number; next: number; extra: Record<string, string>; played: string[]; hurt: boolean; wasHurt?: boolean; report: DayReport }

const pairOf = (g: ScheduledGame) => `${g.level}:${[g.home, g.away].sort().join()}`
export const isMine = (world: World, g: ScheduledGame) => !world.me.freeAgent && g.level === world.me.level && (g.home === world.me.teamId || g.away === world.me.teamId)

function stepsOf(world: World, day: number, makeups: ScheduledGame[]): Step[] {
  const today = (world.schedule[day]?.games ?? []).map(g => ({ g, makeup: false, weather: weatherFor(world.seed, world.year, day, g, false, world.calendar) }))
  return [...makeups.map(g => ({ g, makeup: true })), ...today]
}

function twiceOf(steps: Step[]): Record<string, number> {
  const twice: Record<string, number> = {}
  for (const s of steps) if (!rained(s)) twice[pairOf(s.g)] = (twice[pairOf(s.g)] ?? 0) + 1
  return twice
}

function playOne(world: World, run: DayRun, g: ScheduledGame, makeup: boolean, series?: MinorSeries): void {
  const { day, o, report, played, twice } = run
  const innings = g.level !== 'MLB' && twice[pairOf(g)] > 1 ? MINOR_DOUBLEHEADER_INNINGS : undefined
  // 경기 중 비는 처음 치르는 날에만. 이어서 치를 날이 있어야 멈춘다
  const stop = world.calendar && !makeup && !series ? stopInning(world.seed, world.year, day, g) : null
  const to = stop === null ? null : makeupDayFor(world, day, g)
  const my = isMine(world, g) ? ++run.nth : 0 // 내 팀의 몇 번째 경기인지: 아침에 정한 라인업을 순서대로 쓴다
  const out = playScheduledGame(world, g, day, { makeup, postseason: !!series, call: my ? o.call : undefined, mySide: my === 1 ? o.mySide : undefined,
    planned: my === 2 ? o.mySide2 : undefined, innings, stopAfter: to === null ? undefined : stop! })
  if (!out) return
  report.games++
  for (const id of appeared(out.result)) played.add(id)
  if (series) recordMinor(world, series, out.result.homeRuns > out.result.awayRuns)
  if (out.result.halted === 'suspended') {
    const r = out.result
    ;(world.makeups[to!] ??= []).push({ ...g, from: day, resume: { inning: r.innings, home: r.homeRuns, away: r.awayRuns, winner: r.winnerId, loser: r.loserId,
      innings: innings ?? 9, appeared: [...appeared(r)] } })
  }
  if (isMine(world, g)) {
    const game = myReport(world, g, out, g.resume?.innings ?? innings ?? 9, !!series)
    if (!report.myGame) report.myGame = game
    else report.myGame2 = game // 순연 경기가 겹친 날
  }
}

function runSteps(world: World, run: DayRun, steps: Step[], from: number, until: number): void {
  for (const s of steps.slice(from, until)) {
    if (!rained(s)) { playOne(world, run, s.g, s.makeup); continue }
    const { g, weather } = s, report = run.report
    report.postponed++
    const to = makeupDayFor(world, run.day, g)
    if (to !== null) (world.makeups[to] ??= []).push({ ...g, from: run.day })
    if (isMine(world, g) && !report.myGame) report.myGame = rainReport(g, weather!)
  }
}

function closeDay(world: World, run: DayRun): DayReport {
  const { day, report, played } = run
  for (const { s, g } of minorGames(world)) if (!weatherFor(world.seed, world.year, day, g, false, world.calendar).rain) playOne(world, run, g, false, s)
  run.rehabBack() // 서비스 타임은 원래 레벨로 센다

  world.lg = levelBaselines(world)
  aiDailyHurt(world, run.day)
  report.myRecovered = endOfDay(world, played).myRecovered
  accrueDay(world)
  run.sendBack() // 서비스 타임을 센 뒤에 돌려보낸다
  const inj = world.status[world.me.playerId]?.injury
  if (inj && !run.hurt) report.myInjury = inj.spec
  world.dayIndex++
  return report
}

/** 하루를 한 번에 치른다 */
export function playDay(world: World, o: PlayOpts = {}): DayReport {
  const report = playFirst(world, o)
  return world.midday ? playSecond(world, o) : report
}

/** 하루를 시작해 치른다. 내 더블헤더 날이면 2차전 앞에서 멈추고 world.midday를 남긴다(그때 돌려주는 기록에는 1차전만 있다) */
export function playFirst(world: World, o: PlayOpts = {}): DayReport {
  const day = world.dayIndex
  const hurt = world.status[world.me.playerId]?.injury != null
  const report: DayReport = { dayIndex: day, games: 0, postponed: 0, myGame: null, myInjury: null, myRecovered: false }

  // 장거리 이동: 그날 경기 전에 MLB 선수 피로가 오른다. 비로 밀렸거나 순연해 치르는 곳도 거친 경기장이다
  if (day === 0) world.parks = {} // 새 시즌은 이동 없이 시작한다
  const parks = (world.parks ??= {}), tired = new Set<string>()
  for (const g of [...(world.makeups[day] ?? []), ...(world.schedule[day]?.games ?? [])]) if (g.level === 'MLB') for (const t of [g.home, g.away]) {
    if (parks[t] && !tired.has(t) && travelHours(parks[t], g.home) >= TRAVEL_MIN_HOURS) {
      tired.add(t)
      for (const id of world.clubs[clubKey(t, 'MLB')]) { const st = world.status[id]; st.fatigue = clamp(st.fatigue + TRAVEL_FATIGUE, 0, 100) }
    }
    parks[t] = g.home
  }

  snapshotHalf(world, day)
  const makeups = world.makeups[day] ?? []
  delete world.makeups[day]
  if (makeups.length) (world.madeUp ??= {})[day] = makeups
  const steps0 = stepsOf(world, day, makeups)
  const extra = addExtraMen(world, day, steps0.filter(s => !rained(s)).map(s => s.g))
  const rehabBack = rehabDown(world)
  const steps = stepsOf(world, day, makeups) // 재활 경기면 내 레벨이 바뀐 뒤에 내 경기를 가린다
  const run: DayRun = { day, o, report, played: new Set(), twice: twiceOf(steps), nth: 0, hurt, sendBack: extra.back, rehabBack }
  const mine = steps.flatMap((s, i) => (!rained(s) && isMine(world, s.g) ? [i] : []))
  const pause = mine.length > 1 ? mine[1] : null
  runSteps(world, run, steps, 0, pause ?? steps.length)
  if (pause === null) return closeDay(world, run)
  rehabBack(); extra.back()
  world.midday = { day, next: pause, extra: extra.picked, played: [...run.played], hurt, report }
  return report
}

/** 멈춘 더블헤더 날을 2차전부터 이어 치르고 하루를 마친다. 돌려주는 기록에는 두 경기가 다 있다 */
export function playSecond(world: World, o: PlayOpts = {}): DayReport {
  const m = world.midday
  if (!m || m.day !== world.dayIndex) throw new Error('이어 치를 더블헤더가 없습니다')
  delete world.midday
  const extra = addExtraMen(world, m.day, [], m.extra)
  const rehabBack = rehabDown(world)
  const steps = stepsOf(world, m.day, world.madeUp?.[m.day] ?? [])
  const run: DayRun = { day: m.day, o, report: m.report, played: new Set(m.played), twice: twiceOf(steps), nth: 1, hurt: m.hurt, sendBack: extra.back, rehabBack }
  runSteps(world, run, steps, m.next, steps.length)
  return closeDay(world, run)
}
