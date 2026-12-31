import { settleMinorContracts } from './minor-contract'
import { LEVEL_NAME_KO, TEAMS, teamDisplayName, type Level } from '../data/teams'
import { midReview, welcomeOf } from './debut'
import { canPlayAt } from '../sim/game'
import type { TeamGameSide } from '../sim/game'
import type { Player, Position } from '../sim/types'
import type { Weather } from '../sim/weather'
import { defaultChoice, offerMinorOptout } from './choices'
import { announceAllStars, announceAwards, computeAwards, playAllStarGame } from './awards'
import { welcomeDraft } from './club-news'
import { adjustTrust, remember } from '../npc/state'
import { lines, type Decisions } from './decisions'
import { finishMinorPost, playFirst, playSecond, trainingHurt, type Midday, type DayReport, type MyGameReport } from './day'
import { inningsText, recordGame } from './form'
import { applyManagerCall, lockedIds, buildSide, buildSideFrom, managerOptions, restReason, secondSide, snapshotSide, type ManagerCall, type SideSnapshot } from './lineup'
import { hitterValue } from './overall'
import { notMine, stopEvent, type CareerEvent } from './events'
import { nextDraftOrder, runAmateurDraft } from './draft'
import { faOffers, isFreeAgent, mustDecide, openFreeAgency, requestExtension } from './my-contract'
import { cbtPayroll, cbtTax } from './market'
import { moveBonus, mgrEval as formBonus, weeklyTrust, levelStats } from './perf'
import { applyFront, frontTradeAllowed, protectedMove, retireUnsigned, signMajor, weekNotices } from './offseason'
import { settleSeasonMoney } from './money'
import { awardPpi } from './ppi'
import { callSpotStarters, returnSpotStarters } from './spot-start'
import { keepFrontBand } from './opinion'
import { clearIL, expandRosters, fillMinorStaffs, processIL, settleSeason, shrinkRosters } from './roster'
import { fromRole, noteInto, postIl, postMoves, postSeasonResult, snapMlb, type Note } from './news'
import { runGmCheck } from './gm-ai'
import { growWeek } from './growth'
import { easeSlump, tickForm } from './streak'
import { followCoach, logEffort } from './coach-trust'
import { setPostRosters } from './post-roster'
import { tickPressure } from './pressure'
import { slumpTalks } from './slump'
import { settleWaivers } from './waivers'
import { absDay } from './form'
import { fixNumbers } from './numbers'
import { PITCH_OFFER_GAP, POSITION_OFFER_GAP } from './rules'
import { pitchCandidate, pitchOfferLine, respondPitch } from './pitch-offer'
import { positionCandidates, positionReason } from './positions'
import { inMinorPost, minorGames, minorOutcome, seedMinorPost } from './minor-post'
import { ROUND_KO, playPostseasonDay, postseasonTeams, seedPostseason, seriesGame } from './postseason'
import { canTradeMe, runTrades, seasonTradeLimit } from './trade'
import { bodyTalks, onInjury, onRecovery } from './medical'
import { pursueTrade, reviewTalk, tradeTalk } from './front-talks'
import { autoAnswer, queueChat, TOPICS } from './chat'
import { eventGame, eventSide, inEvent } from './event-day'
import { patchOrder } from './batting-order'
import { coachTalks, longSlump, managerTalks, mediaTalks, openTalks, penTalk, batTalk } from './talks'
import { rehabDown, withRehab } from './rehab'
import { ensurePen, patchPen } from './pen'
import { adjustForStarter } from './platoon-order'
import { holdMeetings } from './meeting'
import { reviewManagers } from './manager-review'
import { AGENT_EXTEND_DAY, CBT_HARD_OVER_K, DRAFT_LOTTERY_PICKS, CBT_THRESHOLD_K, GM_INTERVAL_DAYS, IL_LONG_DAYS, POSITION_KO, SEPTEMBER } from './rules'
import { dateOfDay, weatherFor, type ScheduledGame } from './schedule'
import { addPopularity, mentalOf } from './style'
import { applyAction, autoRest, pruneEffects, validateAction } from './training'
import { milestones } from './milestones'
import { addNews, clubKey, myRatings, statOf, type ClubKey, type MyAction, type Phase, type World, newsDay } from './world'
import { clamp } from '../util'
import { checkDue } from './front-reason'
import { withoutLine, withChecks } from './checks'
import { allStarReason } from './notice-reason'

export * from './events'
export { changeStyle } from './style-change'
export { advanceWeek, rebalanceOrg, requestRetire, respondConsent, respondPosition } from './offseason'
export { perfBonus } from './perf'
export { respondPitch }

/** half: 더블헤더 1차전을 치르고 멈췄다(report에는 1차전만 있다). 다시 stepDay를 부르면 2차전부터 이어 치른다 */
type StepResult = { report: DayReport | null; events: CareerEvent[]; half?: true }
/** 아침에 이미 정한 값: 다시 묻지 않는다 */
type Prepared = { call: ManagerCall | null; mySide: SideSnapshot | null; mySide2?: SideSnapshot }
export type FastMode = 'nextGame' | 'week' | 'nextEvent' | 'seasonEnd'
type DayGame = { opponent: string; home: boolean; weather: Weather | null }
type DayBrief = {
  dayIndex: number; month: number; dom: number; phase: Phase; teamId: string; level: Level; fatigue: number; wear: number; injury: string | null; rehab?: true
  game: DayGame | null; games: DayGame[]; actions: MyAction['kind'][]
}

const ACTIONS: MyAction['kind'][] = ['batting', 'fielding', 'conditioning', 'pitching', 'rest', 'allround']
const mine = (w: World) => (g: ScheduledGame) => g.level === w.me.level && (g.home === w.me.teamId || g.away === w.me.teamId)

/** 그날 내 클럽 경기 전부(재편성이 먼저, 치르는 순서). 포스트시즌이면 진행 중인 내 시리즈의 다음 경기. */
export const todaysGames = (w: World): { g: ScheduledGame; makeup: boolean }[] => withRehab(w, () => gamesToday(w))

function gamesToday(w: World): { g: ScheduledGame; makeup: boolean }[] {
  if (w.me.freeAgent && w.phase !== 'offseason') return []
  if (w.phase === 'season') return [
    ...(w.makeups[w.dayIndex] ?? []).filter(mine(w)).map(g => ({ g, makeup: true })),
    ...(w.schedule[w.dayIndex]?.games ?? []).filter(mine(w)).map(g => ({ g, makeup: false })),
    ...(inMinorPost(w) ? minorGames(w).filter(x => mine(w)(x.g)).map(x => ({ g: x.g, makeup: false })) : []),
  ]
  if (w.phase === 'postseason' && w.me.level === 'MLB' && w.postseason && w.postseason.round !== 'done') {
    const s = w.postseason.series.find(x => x.round === w.postseason!.round && x.winner === null && (x.high === w.me.teamId || x.low === w.me.teamId))
    return s && !s.rest ? [{ g: { level: 'MLB', ...seriesGame(s) }, makeup: false }] : []
  }
  return []
}

export const todaysGame = (w: World): { g: ScheduledGame; makeup: boolean } | null => todaysGames(w)[0] ?? null

export function dayBrief(world: World): DayBrief {
  const me = world.me, st = world.status[me.playerId]
  const games = todaysGames(world).map(tg => ({
    opponent: teamDisplayName(tg.g.home === me.teamId ? tg.g.away : tg.g.home, tg.g.level),
    home: tg.g.home === me.teamId,
    weather: weatherFor(world.seed, world.year, world.dayIndex, tg.g, tg.makeup, world.calendar),
  }))
  return {
    dayIndex: world.dayIndex, ...dateOfDay(world.dayIndex), phase: world.phase, teamId: me.teamId, level: me.level,
    fatigue: st.fatigue, wear: st.wear ?? 0, injury: st.injury?.name ?? null, ...(st.rehab && { rehab: true as const }), game: games[0] ?? null, games,
    actions: ACTIONS.filter(k => validateAction(world, k === 'fielding' ? { kind: 'fielding' } : { kind: k }) === null),
  }
}

export function tone(report: DayReport | null): 'great' | 'bad' | null {
  const g = report?.myGame
  if (!g?.played) return null
  if (g.best) return 'great'
  if (g.bat) return g.bat.ab >= 4 && g.bat.h === 0 && g.bat.k >= 2 ? 'bad' : null
  if (g.pitch) return g.pitch.outs <= 9 && g.pitch.r >= 5 ? 'bad' : null
  return null
}

export function summarize(report: DayReport): string {
  const b = report.myGame!.bat, p = report.myGame!.pitch
  return b ? `${b.ab}타수 ${b.h}안타${b.hr ? ` ${b.hr}홈런` : ''}` : `${inningsText(p!.outs)} ${p!.r}실점`
}

/** 오늘 내 팀 경기가 있으면 감독에게 라인업과 작전 계획을 묻는다. 감독 대사 이벤트는 항상 하나 만든다. 결정은 상태를 바꾸지 않는다. */
export async function askLineup(world: World, decisions: Decisions): Promise<{ call: ManagerCall; side: TeamGameSide; second?: TeamGameSide; event: CareerEvent } | null> {
  const me = world.me
  // 대표팀은 world.clubs에 없다: 선수 목록(ids)과 NPC 팀(npcTeam)을 따로 넘긴다
  const event = inEvent(world)
  let back = rehabDown(world) // 재활 중이면 아래 클럽의 라인업을 짠다. LLM을 기다리는 동안은 되돌려 둔다
  try {
  let side, ids: string[] | undefined, npcTeam: string | undefined, day = world.dayIndex, oppStarter: Player | undefined
  if (event) {
    if (!eventGame(world)) return null
    ;({ ids, teamId: npcTeam, day } = eventSide(world))
  } else {
    const tg = todaysGame(world)
    if (!tg || weatherFor(world.seed, world.year, world.dayIndex, tg.g, tg.makeup, world.calendar).rain) return null
    try { oppStarter = buildSide(world, tg.g.home === me.teamId ? tg.g.away : tg.g.home, tg.g.level, day).startingPitcher } catch { /* 상대 선발을 모르면 조정하지 않는다 */ }
  }
  try { side = npcTeam ? buildSideFrom(world, ids!, npcTeam, day) : buildSide(world, me.teamId, me.level, day) } catch { return null }
  // 상대 선발이 정해졌으니 감독이 상성에 맞춰 라인업을 먼저 고친다(내 선수도 대상: 안전 조건은 platoon-order)
  if (oppStarter) side = adjustForStarter(world, side, oppStarter, { me: day }) // 안내 문구는 평소와 같다(바뀐 사유는 따로 알리지 않는다)
  const batter = (p: Player, position: Position) => ({
    id: p.id, name: p.name, position, bats: p.bats,
    contact: p.bat.contact, power: p.bat.power, eye: p.bat.eye, speed: p.bat.speed, value: Math.round(hitterValue(p) + formBonus(world, p.id, me.level)),
  })
  const pitcher = (p: Player) => ({ id: p.id, name: p.name, ...p.pitch! })
  const options = managerOptions(world, side, day, ids)
  const spots = side.lineup.map(s => s.position)
  const request: Parameters<Decisions['lineup']>[0] = {
    order: side.lineup.map(s => batter(s.player, s.position)), myId: me.playerId, locked: lockedIds(world, side, day, ids),
    // 벤치 선수의 position은 본래 포지션, canPlay는 오늘 대신 들어갈 수 있는 자리
    bench: options.benchIds.map(id => world.players[id]).map(p => ({ ...batter(p, p.position), canPlay: spots.filter(pos => canPlayAt(p, pos)) })),
    starters: options.starterIds.map(id => pitcher(world.players[id])), starterId: side.startingPitcher.id,
    relievers: side.bullpen.map(pitcher), ...(npcTeam && { npcTeam }),
  }
  back()
  const r = await decisions.lineup(request)
  back = rehabDown(world)
  const final = applyManagerCall(world, side, day, r, ids)
  const spot = (x: TeamGameSide): string | null => {
    const i = x.lineup.findIndex(s => s.player.id === me.playerId)
    return i >= 0 ? `${i + 1}번 ${POSITION_KO[x.lineup[i].position]}로 나갑니다.${x.lineup[i].why ? `\n${x.lineup[i].why}` : ''}` : x.startingPitcher.id === me.playerId ? '선발로 나갑니다.' : null
  }
  // 더블헤더면 2차전 라인업도 지금 정해 함께 알린다
  const two = !event && todaysGames(world).filter(x => !weatherFor(world.seed, world.year, world.dayIndex, x.g, x.makeup, world.calendar).rain).length > 1
  const second = two ? secondSide(world, final, r, day) : undefined
  const mine = spot(final)
  const myself = world.players[me.playerId]
  const why = myself.position !== 'P' && !world.status[me.playerId].injury ? restReason(world, ids ?? world.clubs[clubKey(me.teamId, me.level)], myself, day) : null
  const benched = why === 'tired' ? '피로가 쌓여 벤치에서 쉽니다.' : why === 'plan' ? '정기 휴식일이라 벤치에서 쉽니다.' : '벤치에서 대기합니다.'
  const template = second ? `1차전: ${mine ?? benched}\n2차전: ${spot(second) ?? benched}`
    : mine ? (mine === '선발로 나갑니다.' ? '오늘 ' : '오늘은 ') + mine : `오늘은 ${benched}`
  return { call: r, side: final, ...(second && { second }), event: { kind: 'npc', text: template } }
  } finally { back() }
}

/** 경기 뒤 내 몸: 새 부상이면 메디컬 결정과 대화, 다 나았으면 복귀 처리 */
export async function bodyCheck(world: World, decisions: Decisions, hadInjury: boolean, note: Note, events: CareerEvent[]): Promise<void> {
  const status = () => world.status[world.me.playerId]
  const inj = status().injury
  if (inj && !hadInjury) {
    ;(world.me.injuries ??= []).push({ year: world.year, dayIndex: newsDay(world), name: inj.name, days: 0, open: true, ...(inj.spec.part && { part: inj.spec.part, cause: inj.spec.cause }) })
    const m = await decisions.medical({ injury: inj.spec, fatigue: status().fatigue, day: world.year + world.dayIndex })
    inj.daysLeft = clamp(Math.round(m.recoveryDays), inj.spec.minDays, inj.spec.maxDays)
    remember(world, 'medical', `${inj.name}으로 쉬어야 함`)
    onInjury(world)
    const chat = queueChat(world, 'medical.injury', `${inj.how ? `${inj.how} · ` : ''}${inj.name}: 약 ${inj.daysLeft}일`)
    chat.line = m.line
    addNews(world, m.line, 'mine', false, { ...fromRole(world, 'medical'), bio: '' })
    if (inj.daysLeft >= IL_LONG_DAYS) addNews(world, `큰 부상: ${inj.name}, 약 ${inj.daysLeft}일 결장`, undefined, true, { bio: '' })
    events.push({ kind: 'injury', text: m.line, from: 'medical', chat: chat.id })
  } else if (hadInjury && !inj) { onRecovery(world); note('recovered', status().rehab ? '부상이 다 나아 재활 경기를 시작합니다' : '부상에서 회복했습니다') }
}

/** 정규시즌의 하루 시작: 연장 요청, 올스타 발표와 드래프트, 올스타전 */
export function seasonDayStart(world: World, note: Note, events: CareerEvent[]): { halfTime: boolean; allStar: MyGameReport | null } {
  const me = world.me
  let halfTime = false, allStar: MyGameReport | null = null
  ensurePen(world); patchPen(world); patchOrder(world) // 불펜·타자 보직은 PEN.days마다 다시 정하고, 주중에 바뀐 명단은 그날 고친다
  if (world.dayIndex > 0 && dateOfDay(world.dayIndex).dom === 1) { reviewManagers(world, 'month', note, events); holdMeetings(world) } // 프런트의 월간 감독 평가, 4자 회의
  if (me.strategy === 'extend' && world.dayIndex >= AGENT_EXTEND_DAY && requestExtension(world).ok) note('offer', '에이전트가 구단에 연장 계약을 요청했습니다')
  const kind = world.schedule[world.dayIndex]?.kind
  if (world.schedule[world.dayIndex + 1]?.kind === 'allstar') {
    announceAllStars(world)
    if ([...world.allStars!.AL, ...world.allStars!.NL].includes(me.playerId)) events.push({ kind: 'allstar', text: withChecks('올스타에 선정됐습니다.', allStarReason(world)) })
    // 지명 id는 저장하지 않는다. 국제 계약이 하위 라운드 신인을 지울 수 있다
    const picks = runAmateurDraft(world)
    const told = (label: string, p: (typeof picks)[number] | undefined) => { if (p) { note('news', `${label}: ${teamDisplayName(p.teamId, 'MLB')}, ${world.players[p.id].name} 지명`); notMine(events) } }
    told('드래프트 전체 1순위', picks[0])
    told(`드래프트 ${teamDisplayName(me.teamId, 'MLB')} 1라운드`, picks.find(p => p.teamId === me.teamId))
    welcomeDraft(world, picks.filter(p => p.teamId === me.teamId))
  }
  if (kind === 'allstar') { allStar = playAllStarGame(world).mine; halfTime = true }
  return { halfTime, allStar }
}

/** 그날의 경기(포스트시즌이면 포스트시즌 경기)를 치르고 기록·소식을 남긴다. 주 1회 성장도 여기서 한다.
 *  내 더블헤더 날이면 1차전 뒤에 멈춘다(world.midday). 그때 부르면 2차전부터 치르고 하루를 마친다 */
function playToday(world: World, free: boolean, plan: { call?: ManagerCall; mySide?: SideSnapshot; mySide2?: SideSnapshot }, note: Note, postNews: (text: string) => void, announce: (e: CareerEvent[]) => void = () => {}): DayReport | null {
  const me = world.me, player = () => world.players[me.playerId], status = () => world.status[me.playerId]
  const { call, mySide, mySide2 } = plan
  let report: DayReport | null = null
  const resumed = world.midday
  if (!resumed) { tickForm(world); tickPressure(world); world.today = world.dayIndex }
  if (world.phase === 'season') {
    report = resumed ? playSecond(world, { call, mySide2 }) : playFirst(world, { call, mySide, mySide2 })
    // 1차전은 멈출 때 이미 적었다: 이어 치른 날은 2차전만 적는다
    const part = resumed?.report.myGame ? { ...report, myGame: report.myGame2 ?? null, myGame2: undefined } : report
    recordGame(world, part)
    for (const m of milestones(world, part)) { // 기사는 마일스톤만 쓴다
      note('news', m, 'media')
      world.news.at(-1)!.bio = m.replace(`${player().name}, `, '').replace(/\.$/, '')
    }
    if (world.midday) return report
    offerMinorOptout(world, note)
    const outcome = minorOutcome(world)
    if (outcome) {
      const { level } = world.minorPost!
      postNews(`${LEVEL_NAME_KO[level as Exclude<Level, 'MLB'>]} 포스트시즌 ${outcome === 'champion' ? '우승!' : '탈락'}`)
      if (outcome === 'champion') { (me.minorTitles ??= []).push({ year: world.year, teamId: me.teamId, level }); Object.assign(world.news.at(-1)!,
        { turning: true, bio: `${LEVEL_NAME_KO[level as Exclude<Level, 'MLB'>]} 우승` }) }
    }
  } else {
    const ps = world.postseason!, team = me.teamId, round = ps.round, out = round !== 'done' && ps.eliminated.includes(team), champion = ps.champion
    report = playPostseasonDay(world, { call, mySide }).report ?? null
    if (world.postseason!.round !== round && world.postseason!.round !== 'done') announce(setPostRosters(world)) // 다음 라운드 26인
    if (me.level === 'MLB' && !free && round !== 'done') {
      if (!out && ps.eliminated.includes(team)) postNews(`팀이 ${ROUND_KO[round]}에서 탈락했습니다`)
      else if (!champion && ps.champion === team) {
        postNews('팀이 월드시리즈에서 우승했습니다')
        Object.assign(world.news.at(-1)!, { turning: true, bio: '월드시리즈 우승' })
      }
    }
  }
  if (world.dayIndex % 7 === 0) {
    growWeek(world)
    if (world.phase === 'season' && !free && !status().injury && !status().il) {
      weeklyTrust(world)
    }
    if (world.phase === 'season' && !free) followCoach(world) // 다쳐 있어도 코치는 노력을 본다

  }
  return report
}

/** 14일마다 프런트가 승격·강등·트레이드를 보고, 감독이 포지션을 권한다 */
async function frontCheck(world: World, decisions: Decisions, free: boolean, note: Note, events: CareerEvent[]): Promise<void> {
  const me = world.me, player = () => world.players[me.playerId], status = () => world.status[me.playerId]
  if (world.phase === 'season' && !free && world.dayIndex > 0 && checkDue(world.dayIndex, me.recheck) && !status().il && !world.waivers.some(w => w.id === me.playerId)) {
    delete me.recheck
    const p = player()
    const r = await decisions.front({ player: p, level: me.level, perfBonus: moveBonus(world), age: p.age, canTrade: canTradeMe(world), day: world.year + world.dayIndex, move: protectedMove(world) })
    applyFront(world, r.move === 'trade' && !frontTradeAllowed(world) ? 'hold' : r.move, r.line, (kind, text, from, veto, official) => {
      note(kind, text, from, veto, official)
      if (from !== 'front' || (kind !== 'promotion' && kind !== 'demotion' && kind !== 'dfa')) return
      // 옮긴 뒤에 불려서 대화의 club은 새 클럽이다. 대사는 따로 보여 주니 facts에서 뺀다
      const chat = queueChat(world, 'front.notice', withoutLine(text, r.line))
      // 룰5 복귀처럼 그 대사가 붙지 않은 소식은 비워 둔다(화면이 채운다)
      if (text.includes(r.line)) chat.line = r.line
      events.at(-1)!.chat = chat.id
    })
    const lastOffer = me.posOfferedAt
    const recent = lastOffer !== undefined && absDay(world) - lastOffer < POSITION_OFFER_GAP
    const candidates = p.position === 'P' || me.pendingOffer || recent ? [] : positionCandidates(world, p.id)
    if (candidates.length) {
      const a = await decisions.positionAdvice({ player: p, candidates })
      if (a.pick) { me.pendingOffer = a.pick; me.posOfferedAt = absDay(world); remember(world, 'manager', '포지션 변경·확대를 권함'); note('positionOffer', withChecks(a.line || '감독이 포지션 변경을 권합니다', positionReason(world, a.pick)), 'manager') }
    }
    // 코치의 구종 제안(투수): 간격을 두고, 다른 제안이 걸려 있지 않을 때
    const lastPitch = me.pitchOfferedAt
    if (p.position === 'P' && !me.pendingPitch && !(lastPitch !== undefined && absDay(world) - lastPitch < PITCH_OFFER_GAP)) {
      const c = pitchCandidate(world)
      if (c) { me.pendingPitch = c; me.pitchOfferedAt = absDay(world); remember(world, 'coach', '구종 습득·포기를 권함'); note('pitchOffer', pitchOfferLine(c), 'coach') }
    }
  }
}

/** 정규시즌이 끝나는 날: 확장 로스터를 줄이고 포스트시즌을 편성한다 */
function endRegularSeason(world: World, fast: boolean, note: Note, events: CareerEvent[], postNews: (text: string) => void): void {
  const me = world.me
  finishMinorPost(world)
  world.phase = 'postseason'
  if (me.choice?.kind === 'minorOptout') defaultChoice(world) // 옵트아웃은 정규시즌까지
  const up = me.level === 'MLB'
  const expandedRoster = snapMlb(world)
  shrinkRosters(world)
  postMoves(world, expandedRoster) // 확장 로스터가 끝나며 AAA로 내려가는 선수들
  if (up && me.level !== 'MLB') note('demotion', '확장 로스터가 끝나 AAA로 돌아갑니다')
  world.postseason = seedPostseason(world)
  if (me.level === 'MLB' && postseasonTeams(world.postseason).includes(me.teamId)) postNews('팀이 포스트시즌에 진출했습니다')
  events.push(...setPostRosters(world)) // 와일드카드 26인
  note('phase', '정규시즌이 끝났습니다')
  reviewManagers(world, 'end', note, events) // 시즌 평가: 포스트시즌 진출이 가려진 뒤
  events.push(...openTalks(world, [reviewTalk(world, 'end')].flatMap(p => p ?? []), { fast, day: world.dayIndex }))
}

/** 포스트시즌이 끝나는 날: 시즌 정산을 하고 비시즌으로 넘어간다 */
function endPostseason(world: World, note: Note, events: CareerEvent[]): void {
  const me = world.me
  postSeasonResult(world)
  const before = me.awards.length
  if (awardPpi(world, computeAwards(world)).includes(me.teamId)) { note('news', '유망주 승격 보상: 드래프트 지명권을 받았습니다'); notMine(events) }
  me.seasons.push({ year: world.year, teamId: me.teamId, level: me.level, stat: structuredClone(statOf(world, me.playerId)), ratings: myRatings(world) })
  for (const id in world.stats) if (world.status[id] && levelStats(world, id).some(r => r.level === 'MLB' && r.stat.g)) world.status[id].mlbSeasons++
  settleMinorContracts(world)
  for (const s of Object.values(world.status)) s.proSeasons++
  world.phase = 'offseason'; world.offseasonWeek = 0; me.pendingTrade = null
  delete me.faRejected // 겨울 시장은 새로 연다
  announceAwards(world, 0)
  settleSeasonMoney(world, me.awards.length - before)
  clearIL(world)
  for (const s of Object.values(world.status)) delete s.rule5 // IL 해제 뒤: 룰5 의무는 시즌까지
  for (const s of Object.values(world.status)) delete s.rehab
  for (const s of Object.values(world.status)) { delete s.form; delete s.deep } // 타격감·투구감은 시즌 안에서만
  world.cbtPenalty = TEAMS.filter(t => cbtPayroll(world, t.id) > CBT_THRESHOLD_K + CBT_HARD_OVER_K).map(t => t.id)
  const tax = cbtTax(world, me.teamId)
  if (tax > 0) { note('news', `사치세: ${Math.round(tax / 10)}만 달러`); notMine(events) }
  world.cbtStreak = Object.fromEntries(TEAMS.filter(t => cbtPayroll(world, t.id) > CBT_THRESHOLD_K).map(t => [t.id, (world.cbtStreak?.[t.id] ?? 0) + 1])) // 세금을 매긴 뒤에 센다
  settleSeason(world)
  world.cash = {}; world.retained = (world.retained ?? []).filter(id => world.status[id]?.contract?.retained)
  world.draftOrder = nextDraftOrder(world)
  world.lotteryRun = Object.fromEntries(world.draftOrder.slice(0, DRAFT_LOTTERY_PICKS).map(id => [id, (world.lotteryRun?.[id] ?? 0) + 1]))
  note('phase', '시즌이 모두 끝났습니다. 비시즌에 들어갑니다')
  weekNotices(world, note, events)
}


/** 하루를 진행하고, 이동한 선수의 등번호를 정리한다 */
export async function stepDay(world: World, action: MyAction, decisions: Decisions, o: StepOpts = {}): Promise<StepResult> {
  const r = await stepDayInner(world, action, decisions, o)
  fixNumbers(world)
  return r
}

type StepOpts = { fast?: boolean; prepared?: Prepared; trained?: boolean; pause?: boolean }

async function stepDayInner(world: World, action: MyAction, decisions: Decisions, o: StepOpts): Promise<StepResult> {
  if (world.midday) return secondHalf(world, decisions, o)
  const events: CareerEvent[] = []
  const me = world.me
  if (me.retired) return { report: null, events }
  if (world.phase === 'offseason') throw new Error('비시즌에는 advanceWeek를 써야 합니다')
  const note = noteInto(world, events)
  const postNews = (text: string) => { note('postseason', text, 'manager'); events.at(-1)!.title = '포스트시즌' }
  const free = isFreeAgent(world) // 답변 기한 안이면 소속팀 없이 하루가 흐른다
  if (free) {
    if (mustDecide(world)) throw new Error('FA 상태입니다. 하루 화면에서 제안에 서명해야 진행할 수 있습니다')
    // 제안을 모두 거절·결렬했으면 다시 받고, 부르는 팀이 정말 없으면 은퇴
    if (!faOffers(world).length) {
      if (openFreeAgency(world).length) note('offer', '새 FA 제안이 도착했습니다')
      else retireUnsigned(world, note)
      return { report: null, events }
    }
  }
  const why = o.trained ? null : validateAction(world, action)
  if (why) throw new Error(why)
  const status = () => world.status[me.playerId]
  const startClub = clubKey(me.teamId, me.level)
  const rosterBefore = snapMlb(world)

  // 코치 신뢰도는 매일 오르내리지 않고, 하루 끝에 남긴 노력과 시즌 성장을 보고 매주 목표값으로 다가간다(coach-trust.ts)
  const hadInjury = status().injury !== null
  if (!o.trained) applyAction(world, action)
  if (!free) trainingHurt(world, action, world.dayIndex)

  let report: DayReport | null = null, halfTime = false, allStar: MyGameReport | null = null
  if (world.phase === 'season') ({ halfTime, allStar } = seasonDayStart(world, note, events))

  let call = o.prepared?.call ?? undefined
  const mySide = o.prepared?.mySide ?? undefined
  let mySide2 = o.prepared?.mySide2
  if (!o.prepared && !o.fast) {
    const l = await askLineup(world, decisions)
    if (l) {
      events.push(l.event); call = l.call
      mySide2 = l.second && snapshotSide(l.second)
    }
  }

  report = playToday(world, free, { call, mySide, mySide2 }, note, postNews, e => events.push(...e))
  const paused = (world as { midday?: Midday }).midday // 위에서 없음을 확인했지만 playToday가 남긴다
  if (paused) {
    // 더블헤더 1차전 뒤: 몸 상태 처리(메디컬)부터는 2차전을 치른 뒤에 하루 몫으로 한 번 한다
    paused.wasHurt = hadInjury
    if (!o.pause) {
      const rest = await secondHalf(world, decisions, { ...o, prepared: { call: call ?? null, mySide: mySide ?? null, mySide2 } })
      return { report: rest.report, events: [...events, ...rest.events] }
    }
    if (status().injury && !paused.hurt) events.push({ kind: 'injury', text: '1차전 도중 몸에 이상이 생겨 2차전에는 나서지 않습니다', from: 'medical' })
    return { report, events, half: true }
  }
  return dayAfter(world, decisions, o, { report, events, note, postNews, free, hadInjury, startClub, rosterBefore, halfTime, allStar })
}

/** 멈춘 더블헤더 날: 2차전부터 치르고 하루를 마친다 */
async function secondHalf(world: World, decisions: Decisions, o: StepOpts): Promise<StepResult> {
  const events: CareerEvent[] = [], me = world.me
  const note = noteInto(world, events)
  const postNews = (text: string) => { note('postseason', text, 'manager'); events.at(-1)!.title = '포스트시즌' }
  const free = isFreeAgent(world), hadInjury = world.midday!.wasHurt ?? world.midday!.hurt
  // 멈춘 동안 추가 인원·재활 선수는 제자리에 있으니 하루를 시작할 때와 같다
  const startClub = clubKey(me.teamId, me.level), rosterBefore = snapMlb(world)
  const report = playToday(world, free, { call: o.prepared?.call ?? undefined, mySide2: o.prepared?.mySide2 }, note, postNews, e => events.push(...e))
  return dayAfter(world, decisions, o, { report, events, note, postNews, free, hadInjury, startClub, rosterBefore, halfTime: false, allStar: null })
}

type DayCtx = { report: DayReport | null; events: CareerEvent[]; note: Note; postNews: (text: string) => void; free: boolean; hadInjury: boolean
  startClub: ClubKey; rosterBefore: ReturnType<typeof snapMlb>; halfTime: boolean; allStar: MyGameReport | null }

/** 휴식을 고른 날 경기에 빠졌으면(경기가 없는 날 포함) 부진이 풀린다. 뛰면서 휴식 훈련만 고른 날은 효과가 없다. 포스트시즌은 따지지 않는다 */
export function restEase(world: World, report: DayReport | null): void {
  const st = world.status[world.me.playerId]
  if (st.restDay === undefined) return
  const sat = report !== null && report.dayIndex === st.restDay && ![report.myGame, report.myGame2].some(g => g?.played)
  delete st.restDay
  if (sat) easeSlump(st, mentalOf(world, world.me.playerId).rest)
}

/** 경기를 다 치른 뒤의 하루: 몸 상태, 명단 이동, 미디어·프런트, 면담 */
async function dayAfter(world: World, decisions: Decisions, o: StepOpts, c: DayCtx): Promise<StepResult> {
  const { events, note, postNews, free, hadInjury, startClub, rosterBefore, halfTime, allStar } = c
  const report = c.report?.display ? null : c.report
  const me = world.me, status = () => world.status[me.playerId]
  // 어제 올린 임시 선발은 부상 처리보다 먼저 돌려놓는다
  for (const c of returnSpotStarters(world)) if (c.up === me.playerId) { me.level = c.from; note('demotion', `임시 선발을 마치고 ${teamDisplayName(c.team, c.from)}로 돌아갑니다`, 'front') }
  await bodyCheck(world, decisions, hadInjury, note, events)
  if (!free) logEffort(world, report)
  restEase(world, report)
  const il = processIL(world) // 포스트시즌에도 다 나은 선수가 복귀하도록 비시즌 전까지 매일
  postIl(world, il)
  if (world.phase === 'season') fillMinorStaffs(world)
  if (il.placed.includes(me.playerId)) {
    const stay = status().il!, record = me.injuries?.at(-1)
    if (record?.open) record.il = stay.long ? 60 : stay.minDays
    // 아침 일정을 따라 진행하면 명단 등재는 다음 날 아침에 알린다(정밀 검사 결과가 나오는 때). 그 밖의 진행은 바로 알린다
    if (world.agenda?.stage === 'morning') me.ilNotice = true
    else note('injury', '부상자 명단에 올랐습니다', 'medical')
  }
  if (il.activated.includes(me.playerId)) note('recovered', '부상자 명단에서 돌아왔습니다')
  if (il.mine) {
    const { up, other } = il.mine
    if (up) signMajor(world)
    else me.pendingConsent = null
    note(up ? 'promotion' : 'demotion', `${teamDisplayName(me.teamId, me.level)}로 ${up ? '승격했습니다' : '내려갑니다'}. ${lines.ilMove(up, world.players[other].name, world.year + world.dayIndex)}`, 'front')
  }
  if (world.phase === 'season' && !world.expanded && dateOfDay(world.dayIndex).month === SEPTEMBER && expandRosters(world).includes(me.playerId)) { signMajor(world); note('promotion', '확장 로스터로 콜업됐습니다') }
  settleWaivers(world, note)
  if (world.phase === 'season' && world.dayIndex > 0 && world.dayIndex % GM_INTERVAL_DAYS === 7) runGmCheck(world)

  const t = tone(report)
  if (t) {
    const m = await decisions.media({ tone: t, summary: summarize(report!), name: world.players[me.playerId].name, day: report!.dayIndex })
    addPopularity(world, m.popularityDelta)
    const d = dateOfDay(report!.dayIndex), memo = `${d.month}월 ${d.dom}일 ${summarize(report!)}`
    adjustTrust(world, 'manager', t === 'great' ? 2 : -1); remember(world, 'manager', memo); remember(world, 'media', memo)
  }

  { const n = seasonTradeLimit(world); if (n) runTrades(world, n) }   // 마감 주에 몰린다
  if (world.phase === 'season' && !free) pursueTrade(world, note)
  await frontCheck(world, decisions, free, note, events)
  if (world.phase === 'season') for (const c of callSpotStarters(world)) if (c.up === me.playerId) {
    me.level = c.to
    if (c.to === 'MLB') signMajor(world)
    note('promotion', `${teamDisplayName(c.team, c.to)}의 다음 경기 임시 선발로 올라갑니다`, 'front')
  }
  postMoves(world, rosterBefore) // 프런트가 정한 승격·강등까지 끝난 뒤에 올린다
  patchPen(world); patchOrder(world) // 오늘 바뀐 명단의 불펜·타자 보직을 바로 채운다(새로 온 투수가 다음 주까지 보직 없이 있지 않게)

  if (world.phase === 'season' && !free) midReview(world, halfTime)
  if (world.phase === 'season') keepFrontBand(world)

  if (world.phase === 'season' && seedMinorPost(world)) postNews(`팀이 ${LEVEL_NAME_KO[me.level as Exclude<Level, 'MLB'>]} 포스트시즌에 진출했습니다`)

  if (world.phase === 'season' && world.dayIndex >= world.schedule.length) {
    endRegularSeason(world, !!o.fast, note, events, postNews)
  } else if (world.phase === 'postseason' && world.postseason!.round === 'done') {
    endPostseason(world, note, events)
  }
  pruneEffects(world)
  // 팀·레벨 이동까지 끝난 뒤에 연다. 기록은 옮기기 전 클럽의 것이라 옮긴 날은 판정하지 않는다
  if (report && !free && world.phase === 'season' && clubKey(me.teamId, me.level) === startClub)
    events.push(...openTalks(world, [...managerTalks(world, report), ...coachTalks(world, report), ...mediaTalks(world, report, t, longSlump(world)), ...bodyTalks(world, report), ...(report.myGame ? slumpTalks(world) : []),
      ...[report.myGame ? reviewTalk(world, 'mid') : null, tradeTalk(world), penTalk(world), batTalk(world)].flatMap(p => p ?? [])], { fast: !!o.fast, day: report.dayIndex }))
  // 기록·면담·인터뷰가 지나간 뒤에 넣는다: 올스타전은 보여 주기만 한다
  if (report && allStar) report.myGame = allStar
  delete world.today
  return { report: c.report, events }
}

/** 한 번에 최대 400일. 매일의 행동은 routine(경기 있는 날 gameDay, 없는 날 offDay, 부상 중이면 휴식). */
export async function fastForward(world: World, mode: FastMode, decisions: Decisions, trained?: MyAction): Promise<{ days: number; stoppedFor: CareerEvent['kind'] | 'done'; events: CareerEvent[] }> {
  let days = 0
  let events: CareerEvent[] = [] // 마지막으로 진행한 날의 것
  const startPhase = world.phase // seasonEnd: 정규시즌이면 포스트시즌 진입까지, 포스트시즌이면 비시즌까지
  while (days < 400) {
    if (world.me.retired) return { days, stoppedFor: 'retired', events }
    if (world.phase === 'offseason') return { days, stoppedFor: 'phase', events }
    if (isFreeAgent(world) && faOffers(world).length) return { days, stoppedFor: 'offer', events }
    // 아침 일정을 거치지 않으니 감독 면담(승격·강등, 새 시즌, 이적, 중간 평가)을 여기서 연다. 확인만 하는 면담은 바로 확인하고, 진로 선택이 있으면 멈춘다
    const hello = world.me.debut || isFreeAgent(world) ? null : welcomeOf(world)
    if (hello) {
      const ask = hello.chats.filter(c => TOPICS[c.topic].options(world, c).length > 1)
      for (const c of hello.chats) if (!ask.includes(c)) autoAnswer(world, c)
      if (ask.length) return { days, stoppedFor: 'usage', events: ask.map(c => ({ kind: 'usage' as const, text: c.facts, from: c.role, chat: c.id })) }
    }
    const hasGame = todaysGame(world) !== null
    let action: MyAction = world.status[world.me.playerId].injury ? { kind: 'rest' } : hasGame ? world.me.routine.gameDay : world.me.routine.offDay
    if (autoRest(world, action, hasGame) || validateAction(world, action) !== null) action = { kind: 'rest' }
    // 첫날에 이미 고른 훈련이 있으면 그것을 한 번만 쓴다
    const done = days === 0 && trained !== undefined
    ;({ events } = await stepDay(world, done ? trained : action, decisions, { fast: true, trained: done }))
    days++
    if (days % 7 === 0) await new Promise(r => setTimeout(r)) // 브라우저가 화면을 그릴 틈을 준다
    const ev = stopEvent(events)
    if (ev) return { days, stoppedFor: ev.kind, events }
    if (mode === 'nextGame' && hasGame) return { days, stoppedFor: 'done', events }
    if (mode === 'week' && days >= 7) return { days, stoppedFor: 'done', events }
    if (mode === 'seasonEnd' && world.phase !== startPhase) return { days, stoppedFor: 'done', events }
  }
  return { days, stoppedFor: 'done', events }
}
