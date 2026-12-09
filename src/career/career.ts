import { LEVELS, TEAMS, teamDisplayName, type Level } from '../data/teams'
import type { Weather } from '../sim/weather'
import { computeAwards, playAllStarGame, selectAllStars } from './awards'
import type { Decisions } from './decisions'
import { playDay, type DayReport } from './day'
import { stopEvent, type CareerEvent } from './events'
import { moveMe, perfBonus } from './offseason'
import { positionCandidates } from './positions'
import { playPostseasonDay, postseasonTeams, seedPostseason, seriesGame } from './postseason'
import { dateOfDay, weatherFor, type ScheduledGame } from './schedule'
import { applyAction, validateAction, weakestRatings } from './training'
import { addNews, clubKey, statOf, type MyAction, type Phase, type World } from './world'

export * from './events'
export { advanceWeek, changeStyle, perfBonus, rebalanceOrg, requestRetire, respondPosition } from './offseason'

export type StepResult = { report: DayReport | null; events: CareerEvent[] }
export type FastMode = 'nextGame' | 'week' | 'nextEvent' | 'seasonEnd'
export type DayBrief = {
  dayIndex: number; month: number; dom: number; phase: Phase; teamId: string; level: Level; fatigue: number; injury: string | null
  game: { opponent: string; home: boolean; weather: Weather | null } | null; actions: MyAction['kind'][]
}

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x))
const ACTIONS: MyAction['kind'][] = ['batting', 'fielding', 'conditioning', 'pitching', 'rest', 'coach']
const mine = (w: World) => (g: ScheduledGame) => g.level === w.me.level && (g.home === w.me.teamId || g.away === w.me.teamId)

/** 그날 내 클럽 경기(재편성이 먼저). 포스트시즌이면 진행 중인 내 시리즈의 다음 경기. */
function todaysGame(w: World): { g: ScheduledGame; makeup: boolean } | null {
  if (w.phase === 'season') {
    const m = (w.makeups[w.dayIndex] ?? []).find(mine(w))
    if (m) return { g: m, makeup: true }
    const g = (w.schedule[w.dayIndex]?.games ?? []).find(mine(w))
    return g ? { g, makeup: false } : null
  }
  if (w.phase === 'postseason' && w.me.level === 'MLB' && w.postseason && w.postseason.round !== 'done') {
    const s = w.postseason.series.find(x => x.round === w.postseason!.round && x.winner === null && (x.high === w.me.teamId || x.low === w.me.teamId))
    return s ? { g: { level: 'MLB', ...seriesGame(s) }, makeup: false } : null
  }
  return null
}

export function dayBrief(world: World): DayBrief {
  const me = world.me, st = world.status[me.playerId]
  const tg = todaysGame(world)
  const game = tg ? {
    opponent: teamDisplayName(tg.g.home === me.teamId ? tg.g.away : tg.g.home, tg.g.level),
    home: tg.g.home === me.teamId,
    weather: weatherFor(world.seed, world.year, world.dayIndex, tg.g, tg.makeup),
  } : null
  return {
    dayIndex: world.dayIndex, ...dateOfDay(world.dayIndex), phase: world.phase, teamId: me.teamId, level: me.level,
    fatigue: st.fatigue, injury: st.injury?.name ?? null, game,
    actions: ACTIONS.filter(k => validateAction(world, k === 'fielding' ? { kind: 'fielding' } : { kind: k }) === null),
  }
}

function tone(report: DayReport | null): 'great' | 'bad' | null {
  const g = report?.myGame
  if (!g?.played) return null
  if (g.bat) return g.bat.h >= 3 || g.bat.hr >= 2 ? 'great' : g.bat.ab >= 4 && g.bat.h === 0 && g.bat.k >= 2 ? 'bad' : null
  if (g.pitch) return g.pitch.outs >= 18 && g.pitch.r <= 1 ? 'great' : g.pitch.outs <= 9 && g.pitch.r >= 5 ? 'bad' : null
  return null
}

function summarize(report: DayReport): string {
  const b = report.myGame!.bat, p = report.myGame!.pitch
  return b ? `${b.ab}타수 ${b.h}안타${b.hr ? ` ${b.hr}홈런` : ''}` : `${(p!.outs / 3).toFixed(1)}이닝 ${p!.r}실점`
}

export async function stepDay(world: World, action: MyAction, decisions: Decisions): Promise<StepResult> {
  const events: CareerEvent[] = []
  const me = world.me
  if (me.retired) return { report: null, events }
  if (world.phase === 'offseason') throw new Error('비시즌에는 advanceWeek를 써야 합니다')
  const why = validateAction(world, action)
  if (why) throw new Error(why)
  const note = (kind: CareerEvent['kind'], text: string) => { addNews(world, text); events.push({ kind, text }) }
  const player = () => world.players[me.playerId], status = () => world.status[me.playerId]

  if (action.kind === 'coach') {
    const r = await decisions.coachAdvice({ player: player(), weakest: weakestRatings(player()) })
    me.coachBonus = r.rating; note('news', r.line)
  }
  applyAction(world, action)
  const hadInjury = status().injury !== null

  let report: DayReport | null = null
  if (world.phase === 'season') {
    const kind = world.schedule[world.dayIndex]?.kind
    if (world.schedule[world.dayIndex + 1]?.kind === 'allstar') {
      world.allStars = selectAllStars(world)
      if ([...world.allStars.AL, ...world.allStars.NL].includes(me.playerId)) events.push({ kind: 'allstar', text: '올스타에 선정됐습니다' })
    }
    if (kind === 'allstar') playAllStarGame(world)
    report = playDay(world)
  } else {
    playPostseasonDay(world)
  }

  const inj = status().injury
  if (inj && !hadInjury) {
    const m = await decisions.medical({ injury: inj.spec, fatigue: status().fatigue })
    inj.daysLeft = clamp(Math.round(m.recoveryDays), inj.spec.minDays, inj.spec.maxDays)
    note('injury', m.line)
  } else if (hadInjury && !inj) note('recovered', '부상에서 회복했습니다')

  const t = tone(report)
  if (t) {
    const m = await decisions.media({ tone: t, summary: summarize(report!) })
    me.popularity = clamp(me.popularity + m.popularityDelta, 0, 100)
    note('news', m.line)
  }

  if (world.phase === 'season' && world.dayIndex > 0 && world.dayIndex % 14 === 0) {
    const p = player()
    const r = await decisions.front({ player: p, level: me.level, perfBonus: perfBonus(world, p.id), age: p.age })
    const i = LEVELS.indexOf(me.level)
    if (r.move === 'promote' && i < LEVELS.length - 1) { moveMe(world, LEVELS[i + 1]); note('promotion', `${teamDisplayName(me.teamId, me.level)}(으)로 승격했습니다. ${r.line}`) }
    else if (r.move === 'demote' && i > 0) { moveMe(world, LEVELS[i - 1]); note('demotion', `${teamDisplayName(me.teamId, me.level)}(으)로 내려갑니다. ${r.line}`) }
    const candidates = p.position === 'P' || me.pendingOffer ? [] : positionCandidates(world, p.id)
    if (candidates.length) {
      const a = await decisions.positionAdvice({ player: p, candidates })
      if (a.pick) { me.pendingOffer = a.pick; note('positionOffer', a.line || '감독이 포지션 변경을 권합니다') }
    }
  }

  if (world.phase === 'season' && world.dayIndex >= world.schedule.length) {
    world.phase = 'postseason'
    world.postseason = seedPostseason(world)
    if (me.level === 'MLB' && postseasonTeams(world.postseason).includes(me.teamId)) note('postseason', '팀이 포스트시즌에 진출했습니다')
    note('phase', '정규시즌이 끝났습니다')
  } else if (world.phase === 'postseason' && world.postseason!.round === 'done') {
    const before = me.awards.length
    computeAwards(world)
    me.seasons.push({ year: world.year, teamId: me.teamId, level: me.level, stat: structuredClone(statOf(world, me.playerId)) })
    for (const t of TEAMS) for (const id of world.clubs[clubKey(t.id, 'MLB')]) if ((world.stats[id]?.g ?? 0) > 0) world.status[id].mlbSeasons++
    world.phase = 'offseason'; world.offseasonWeek = 0
    for (const a of me.awards.slice(before)) events.push({ kind: 'award', text: a })
    note('phase', '시즌이 모두 끝났습니다. 비시즌에 들어갑니다')
  }
  return { report, events }
}

/** 한 번에 최대 400일. 매일의 행동은 routine(경기 있는 날 gameDay, 없는 날 offDay, 부상 중이면 휴식). */
export async function fastForward(world: World, mode: FastMode, decisions: Decisions): Promise<{ days: number; stoppedFor: CareerEvent['kind'] | 'done' }> {
  let days = 0
  const startPhase = world.phase // seasonEnd: 정규시즌이면 포스트시즌 진입까지, 포스트시즌이면 비시즌까지
  while (days < 400) {
    if (world.me.retired) return { days, stoppedFor: 'retired' }
    if (world.phase === 'offseason') return { days, stoppedFor: 'phase' }
    const hasGame = todaysGame(world) !== null
    let action: MyAction = world.status[world.me.playerId].injury ? { kind: 'rest' } : hasGame ? world.me.routine.gameDay : world.me.routine.offDay
    if (validateAction(world, action) !== null) action = { kind: 'rest' }
    const { events } = await stepDay(world, action, decisions)
    days++
    if (days % 7 === 0) await new Promise(r => setTimeout(r)) // 브라우저가 화면을 그릴 틈을 준다
    const ev = stopEvent(events)
    if (ev) return { days, stoppedFor: ev.kind }
    if (mode === 'nextGame' && hasGame) return { days, stoppedFor: 'done' }
    if (mode === 'week' && days >= 7) return { days, stoppedFor: 'done' }
    if (mode === 'seasonEnd' && world.phase !== startPhase) return { days, stoppedFor: 'done' }
  }
  return { days, stoppedFor: 'done' }
}
