import { careerFacts } from './notice-reason'
import { expectedShare } from './level-goals'
import { addWear, wearSeason } from './wear'
import { postAiPlayers, returnUnsignedPosted } from './ai-posting'
import { joinText } from '../util'
import { reviewCoaches } from './coach-turnover'
import { holdMeetings } from './meeting'
import { checkDue, frontReason, daysToCheck, type Fact, type FrontMove, type Side } from './front-reason'
import { check, withChecks } from './checks'
import { policyFact } from './policy-effect'
import { fixNumbers } from './numbers'
import type { Position } from '../sim/types'
import { createRng, hashSeed } from '../sim/rng'
import { agentPerks, promoteAgent } from './agents'
import { popularityProtect, popularityTradeShield } from './popularity'
import { defaultChoice, offerMinorOptout } from './choices'
import { capPraise, frontLevel, frontView, moveBonus, merit, recentFacts, seasonFacts } from './perf'
import { LEVELS, NATIONALITY_KO, teamDisplayName, TEAMS, type Level, type Nationality } from '../data/teams'
import type { Player } from '../sim/types'
import { noteFront, adjustTrust, remember } from '../npc/state'
import type { Decisions } from './decisions'
import { createAfl, createWinter, selectAfl } from './afl'
import { LEAGUES } from './fall-leagues'
import { winterInvite } from './winter'
import { rosterLines } from './roster-lines'
import { concludeIntl, TOURNAMENT_KO } from './intl/offseason'
import { clubRefusal, dueTournament } from './intl/roster'
import { createTournament, intlSideIds } from './intl/tournament'
import { notMine, type CareerEvent } from './events'
import { runIntlSigning } from './draft'
import { passEarlyCampWeek } from './early-camp'
import { extraPlayers } from './generate'
import { forceRetire, growWeek, growWorld, releaseAged } from './growth'
import { closeSeason } from './archive'
import { overall } from './overall'
import { acceptCandidate, askPositionOffer, declineCandidate, positionCandidates } from './positions'
import { absDay, clubLog, stintLog } from './form'
import { evolveRepertoires, pitchCandidate, pitchOfferLine } from './pitch-offer'
import { rollPitchStat } from './pitch-stat'
import { resetSlump } from './slump'
import { buildSideFrom, rotationOf } from './lineup'
import { myPenRole } from './pen'
import { moveOf } from './front-move'
import { RULE5_RESERVE, CORE_SLOTS, EXTRA_SLOTS, HITTER_SLOTS, INFIELD, OUTFIELD, MIN_SALARY_K, MOVE_MIN_GAMES, IDLE_DEMOTE, PEN, PITCHER_COUNT, PROMOTE_MIN_GAMES, MLB_PROMOTE_MARGIN, AFL, INTL,
  OFFSEASON, TRADE_OPEN_WEEK, TRADES_PER_CHECK, UNPLAYED_TRADE_P, SAME_YEAR_TRADE_P, TALK, youthBonus, WINTER } from './rules'
import { ruleNews, ruleOf } from './env'
import { buildSchedule } from './schedule'
import { campRoster, finishCampWeek, majorRival, openCamp } from './spring'
import { campValue, pickActive, setActive } from './spring-roster'
import { runFreeAgency, trimPool } from './gm-ai'
import { payOutstanding } from './money'
import { markPpi } from './ppi'
import { canTradeMe, runTrades, tradeMe } from './trade'
import { settleContracts } from './contracts'
import { closeTalks, faOffers, isFreeAgent, offerExtension, openFreeAgency, signWith, withdrawOffers } from './my-contract'
import { minorFaEligible, runMinorFa } from './minorfa'
import { minorContractOf } from './minor-contract'
import { protectProspects, returnRule5, runMinorRule5, runRule5 } from './rule5'
import { dfa, settleWaivers } from './waivers'
import { addToForty, badlyPlaying, canSendDown, mayRefuse, optionsLeft, syncForty, recallWait, recordOption, optionLimitReached, removeFromForty } from './roster'
import { announceAwards } from './awards'
import { bodyCheck } from './career'
import { markOpening } from './qo'
import { fromRole, noteInto, moveNews, ownerMap, playerLabel, postByClub, type Note } from './news'
import { myPlayer, addNews, stamp, type CareerEnd, clubKey, freshStatus, worldRng, type World } from './world'
import { trackTenure } from './leanings'
import { denyRequests } from './trade-request'
import { seasonLean } from './lean-season'
import { aiExtensions } from './extensions'
import { openingRoster, rememberTeam, thanksCoach, welcomeCoach, welcomeIntl } from './club-news'


/** 내 선수를 같은 구단의 다른 레벨로 옮긴다. 목표 레벨에서 같은 종류 중 overall이 가장 낮은 선수와 자리를 맞바꾼다. */
export function moveMe(world: World, to: Level, consented = false): boolean {
  const id = world.me.playerId
  if (world.status[id].il) throw new Error('부상자 명단 중에는 이동할 수 없습니다')
  const wasMlb = world.me.level === 'MLB'
  if (to === 'MLB' && !wasMlb && recallWait(world, id) > 0) throw new Error('마이너 체류 기간이 남아 있습니다')
  if (LEVELS.indexOf(to) < LEVELS.indexOf(world.me.level)) {
    const c = canSendDown(world, id)
    // 옵션 소진은 동의로도 우회할 수 없다(canSendDown의 사유 순서와 무관하게 직접 확인)
    const noOption = wasMlb && world.forty[world.me.teamId].includes(id) && (optionsLeft(world.status[id]) <= 0 || optionLimitReached(world, id))
    if (!c.ok && (!consented || noOption)) throw new Error('마이너로 내릴 수 없습니다')
  }
  const from = clubKey(world.me.teamId, world.me.level), target = clubKey(world.me.teamId, to)
  const isP = world.players[id].position === 'P'
  const pool = world.clubs[target].filter(x => x !== id && !world.status[x].rule5 && !world.waivers.some(w => w.id === x) && (world.players[x].position === 'P') === isP && world.status[x].il === null
    && (to !== 'MLB' || canSendDown(world, x).ok) && (!wasMlb || recallWait(world, x) === 0))
  if (!pool.length) return false
  const swap = pool.reduce((a, b) => (merit(world, b) < merit(world, a) ? b : a))
  world.clubs[from][world.clubs[from].indexOf(id)] = swap
  world.clubs[target][world.clubs[target].indexOf(swap)] = id
  world.me.level = to
  // 40인 불변식: MLB로 오른 쪽(나 또는 맞바꾼 상대)을 40인에 넣는다. 내려간 쪽의 소속은 그대로.
  if (to === 'MLB') {
    recordOption(world, world.me.teamId, swap)
    addToForty(world, world.me.teamId, id)
    signMajor(world)
  } else if (wasMlb) { recordOption(world, world.me.teamId, id); addToForty(world, world.me.teamId, swap) }
  return true
}

/** 메이저로 올라간 내 선수의 계약 */
export function signMajor(world: World): void {
  const st = world.status[world.me.playerId], kind = world.me.choice?.kind
  if (st.contract?.minor) st.contract = { salaryK: MIN_SALARY_K, yearsLeft: 1 }
  if (kind === 'outright' || kind === 'minorOptout' || kind === 'minorFA') world.me.choice = null // MLB 계약을 지난 거부권으로 버리지 못하게
}

/** 방금 남긴 소식을 이적시장 화면으로 보낸다. */
const tagTransfer = (world: World, tag: string) => { const n = world.news.at(-1)!; n.kind = 'transfer'; n.tag = tag }

/** 메이저에 내 자리를 차지할 만한가: 같은 포지션(없으면 야수 전체)에서 가장 약한 선수보다 MLB_PROMOTE_MARGIN 이상 나아야 한다. */
function beatsMajorLeaguer(world: World): boolean {
  const rival = majorRival(world)
  return !rival || overall(myPlayer(world)) + moveBonus(world) >= merit(world, rival.id) + MLB_PROMOTE_MARGIN * moveOf(world, world.me.teamId).mlb
}

/** to 레벨에 가면 뛸 자리가 있는가: 타자는 선발 라인업, 투수는 선발 로테이션이나 마무리·필승조에 들어야 한다. */
function hasSpot(world: World, to: Level): boolean {
  const { playerId: id, teamId } = world.me, mine = world.players[id], isP = mine.position === 'P'
  const club = world.clubs[clubKey(teamId, to)]
  const same = club.filter(x => (world.players[x].position === 'P') === isP && world.status[x].il === null)
  // moveMe처럼 같은 종류의 가장 약한 선수와 자리를 바꾼 라인업을 짜 본다. 날짜 998은 감독 지시·휴식이 걸리지 않는 날
  if (!same.length) return true
  const swap = same.reduce((a, b) => (merit(world, b) < merit(world, a) ? b : a))
  const st = world.status[id], fatigue = st.fatigue
  st.fatigue = 0
  const ids = [...club.filter(x => x !== swap), id]
  const side = buildSideFrom(world, ids, teamId, 998)
  st.fatigue = fatigue
  if (!isP) return side.lineup.some(s => s.player.id === id)
  return rotationOf(world, ids).some(p => p.id === id) || side.plan.closerId === id || side.plan.setupIds.includes(id)
}

/** 승격·강등에 필요한 최소 경기 수: 기본값에 프런트 성향 배수를 곱한다 */
const minGames = (world: World, base: number): number => Math.max(1, Math.round(base * moveOf(world, world.me.teamId).games))

/** 올라간 뒤(또는 지금 클럽에서) 거의 못 뛰고 있는가. 스스로 쉰 날은 세지 않는다. */
export function idle(world: World): boolean {
  const { games: base, most } = IDLE_DEMOTE[world.players[world.me.playerId].position === 'P' ? 'pitcher' : 'hitter']
  const role = myPenRole(world)
  const games = Math.round(base * moveOf(world, world.me.teamId).idle * (role && role in PEN.idleWindow ? PEN.idleWindow[role as keyof typeof PEN.idleWindow] : 1)) // 등판이 드문 보직은 더 오래 보고, 프런트 성향도 반영
  const recent = stintLog(world).filter(e => !e.sat).slice(-games)
  return recent.length >= games && recent.filter(e => e.played).length <= most
}

/** 구단이 먼저 내보낼 까닭: 부진, 벤치, 5할이 안 되는 팀의 계약 마지막 해 */
function tradeReason(world: World): boolean {
  const { w, l } = world.standings[clubKey(world.me.teamId, 'MLB')]
  return frontLevel(world, world.me.playerId) <= -1 || idle(world)
    || (w + l >= TALK.trade.games && w / (w + l) < 0.5 && world.status[world.me.playerId].contract?.yearsLeft === 1)
}

/** 시즌 중 구단이 먼저 하는 트레이드. 까닭이 있어야 하고, 팀에 온 해나 뛴 경기가 모자랄 때는 드물게만 한다. */
/** 프런트 판단에 쓰는 성향 값. 인기가 높으면 강등 전에 더 참는다(popularity.ts) */
export const protectedMove = (world: World) => { const m = moveOf(world, world.me.teamId); return { ...m, patience: m.patience + popularityProtect(world) } }

export function frontTradeAllowed(world: World): boolean {
  if (!tradeReason(world)) return false
  if (world.me.popularity > 40 && worldRng(world).next() < popularityTradeShield(world)) return false // 팬들의 관심이 큰 선수는 쉽게 보내지 않는다
  if (world.me.teamSince === world.year) return worldRng(world).next() < SAME_YEAR_TRADE_P
  const kind = world.players[world.me.playerId].position === 'P' ? 'pitcher' : 'hitter'
  return clubLog(world).filter(e => e.played).length >= minGames(world, MOVE_MIN_GAMES[kind]) || worldRng(world).next() < UNPLAYED_TRADE_P
}

/** 통보 근거로 쓸 수 있는 확인된 사실들 */
function frontFacts(world: World, move: FrontMove): Fact[] {
  const me = world.me, st = world.status[me.playerId], i = LEVELS.indexOf(me.level), out: Fact[] = []
  const tone = (t: number): Side => (t > 0 ? 'up' : t < 0 ? 'down' : 'both')   // 평범한 기록은 어느 쪽 결정에도 그대로 말한다
  const recent = recentFacts(world), season = seasonFacts(world, frontView(world, me.playerId))
  if (recent) out.push({ key: 'recent', text: recent.text, side: tone(recent.tone) })
  if (season) out.push({ key: 'season', text: season.text, side: tone(season.tone) })
  if (idle(world)) out.push({ key: 'bench', text: '최근 경기 대부분 결장', side: 'down' })
  if (move === 'promote' && i < LEVELS.length - 1) { const spot = hasSpot(world, LEVELS[i + 1]); out.push({ key: 'spot', text: spot ? '윗 레벨에 뛸 자리 있음' : '윗 레벨에 뛸 자리 없음', side: spot ? 'up' : 'stay', ...(!spot && { mark: '✕' }) }) }   // 자리 확인은 라인업을 짜 보는 일이라 승격일 때만 한다(다른 통보는 월드를 건드리지 않는다)
  const wait = me.level === 'AAA' ? recallWait(world, me.playerId) : 0
  if (wait > 0) out.push({ key: 'recall', text: `재호출까지 ${wait}일`, side: 'stay' })
  const kind = world.players[me.playerId].position === 'P' ? 'pitcher' : 'hitter', here = clubLog(world).filter(e => e.played).length, need = minGames(world, MOVE_MIN_GAMES[kind])
  out.push({ key: 'games', text: `이 레벨에서 ${here}경기 출전`, side: here >= need ? 'both' : 'stay' })
  if (me.level !== 'ROK' && optionsLeft(st) > 0) out.push({ key: 'option', text: `옵션 ${optionsLeft(st)}회 남음`, side: 'down', mark: '·' })
  const pol = policyFact(world)
  if (pol) out.push({ key: 'policy', ...pol })
  out.push(...careerFacts(world))
  const { w, l } = world.standings[clubKey(me.teamId, 'MLB')]
  if (w + l >= 30) out.push({ key: 'team', text: `팀 성적 ${w}승 ${l}패`, side: w / (w + l) < 0.5 ? 'down' : 'stay', mark: '·' })
  return out
}
export const reasonOf = (world: World, move: FrontMove): string => frontReason(frontFacts(world, move), move, world.phase === 'season' && checkDue(world.dayIndex, world.me.recheck) ? daysToCheck(world.dayIndex) : undefined)   // 점검일에 나온 통보만 다음 점검을 말한다

/** 프런트 결정을 내 선수에게 적용한다. 강등이 막히면 동의 요청이나 소식으로 돌린다. */
export function applyFront(world: World, move: 'promote' | 'demote' | 'hold' | 'trade', line: string,
  note: Note): void {
  if (world.status[world.me.playerId].il || world.waivers.some(w => w.id === world.me.playerId)) return
  // 거의 못 뛰는 선수는 자리만 차지하므로 내려보낸다. 옵션이 없거나 룰5라 잃게 되는 경우는 두고 본다
  let benched = false
  if (move !== 'trade' && world.phase === 'season' && world.me.level !== 'ROK' && !world.expanded?.includes(world.me.playerId) && idle(world) && !expectedShare(world).best) {   // 팀 운영 방침 때문에 덜 뛰는 것은 내려보낼 까닭이 아니다
    const c = canSendDown(world, world.me.playerId)
    if (c.ok || (c.reason !== 'rule5' && c.reason !== 'option')) { benched = true; move = 'demote'; line = '출전 기회를 주려고 내려보냅니다.' }
  }
  // 뛰어 보지 않은 선수는 능력치만으로 올리거나 내리지 않는다(규칙·LLM 결정 모두)
  if (!benched && (move === 'promote' || move === 'demote')) {
    const kind = world.players[world.me.playerId].position === 'P' ? 'pitcher' : 'hitter'
    const here = clubLog(world).filter(e => e.played).length
    if (move === 'demote' && stintLog(world).filter(e => e.played).length < minGames(world, MOVE_MIN_GAMES[kind])) return // 이번에 올라온 뒤의 경기만 센다
    if (move === 'promote') {
      // 같은 레벨에서 지난 해에 뛴 경험도 센다
      const career = (world.me.splits ?? []).filter(s => s.level === world.me.level).reduce((n, s) => n + s.stat.g, 0)
      if (Math.max(here, career) < minGames(world, PROMOTE_MIN_GAMES[kind][world.me.level])) return
      if (world.me.level === 'AAA' && (recallWait(world, world.me.playerId) > 0 || !beatsMajorLeaguer(world))) return
      const next = LEVELS[LEVELS.indexOf(world.me.level) + 1]
      if (next && !hasSpot(world, next)) return
    }
  }
  executeFront(world, move, line, note)
}

/** 판단을 거친 프런트 결정을 실행한다(관리자 모드는 판단 없이 바로 부른다) */
export function executeFront(world: World, move: 'promote' | 'demote' | 'hold' | 'trade', line: string, note: Note): void {
  const i = LEVELS.indexOf(world.me.level)
  const reason = move === 'hold' ? '' : reasonOf(world, move)   // 옮기기 전의 사실로 쓴다(옮긴 뒤에는 새 클럽 기준이 된다)
  const shown = () => teamDisplayName(world.me.teamId, world.me.level)
  if (move === 'promote' && i < LEVELS.length - 1) { if (!moveMe(world, LEVELS[i + 1])) return; noteFront(world, 'promote'); note('promotion', withChecks(joinText(`${shown()}로 승격했습니다.`, line), reason), 'front') }
  else if (move === 'demote' && i > 0) {
    const c = canSendDown(world, world.me.playerId)
    if (c.ok) { if (!moveMe(world, LEVELS[i - 1])) return; noteFront(world, 'demote'); note('demotion', withChecks(joinText(`${shown()}로 내려갑니다.`, line), reason), 'front') }
    else if (c.reason === 'rule5') {
      const from = world.status[world.me.playerId].rule5!.from
      if (returnRule5(world, world.me.playerId)) note('demotion', world.me.teamId === from ? withChecks(`룰5 규정에 따라 ${teamDisplayName(from, 'MLB')}로 돌아갑니다`, check('✕', '메이저 잔류 의무를 채우지 못함'))
        : `룰5 웨이버에서 ${teamDisplayName(world.me.teamId, 'MLB')}가 데려갔습니다`, 'front')
    }
    else if (c.reason === 'option') dfaMe(world, line, note, check('✕', '남은 옵션 없음'), reason)
    else if (!world.me.pendingConsent) { world.me.pendingConsent = { to: LEVELS[i - 1], reason: c.reason, ...(reason && { why: reason }) }; note('consent', withChecks('프런트가 마이너행을 요청합니다. 동의가 필요합니다.', reason), 'front') }
  } else if (move === 'trade' && !world.me.pendingTrade) {
    const t = tradeMe(world)
    if (t?.pending) { const why = reason; const pending = world.me.pendingTrade as World['me']['pendingTrade']; if (why && pending) pending.why = why; note('consent', withChecks(`${teamDisplayName(t.to, world.me.level)} 트레이드를 추진합니다. 거부권이 있어 동의가 필요합니다.`, why), 'front', true) }
    else if (t) note('trade', `${teamDisplayName(t.to, world.me.level)}로 트레이드됐습니다. ${joinText(reason, line)}`, 'front', undefined, t.official)
    else note('news', '받겠다는 팀이 없습니다')
  }
}

/** 내 선수를 40인에서 제외하고 알린다 */
export function dfaMe(world: World, line: string, note: Note, ...why: string[]): void {
  dfa(world, world.me.teamId, world.me.playerId)
  note('dfa', withChecks(joinText('40인에서 제외(DFA)됐습니다.', line), ...why), 'front', undefined, { text: `DFA: ${teamDisplayName(world.me.teamId, 'MLB')} — ${world.players[world.me.playerId].name}` })
}

/** 동의 요청에 답한다. 수락하면 강등하고, 거절하면 이동 없이 프런트 신뢰도가 1 내려간다. */
export function respondConsent(world: World, accept: boolean): void {
  const c = world.me.pendingConsent
  if (!c) return
  world.me.pendingConsent = null
  if (!accept) {
    adjustTrust(world, 'front', -1); remember(world, 'front', '마이너행 요청을 거절함'); addNews(world, '마이너행 요청을 거절했습니다', 'mine', false, { ...fromRole(world, 'front'), bio: '' })
    // 거부권을 써도 성적이 아주 나쁘면 구단은 40인에서 뺀다
    const me = world.me
    if (c.reason === 'service' && me.level === 'MLB' && !world.status[me.playerId].il && badlyPlaying(world, me.playerId)) {
      dfa(world, me.teamId, me.playerId)
      addNews(world, withChecks('40인에서 제외(DFA)됐습니다', check('✕', '성적 부진'), check('✕', '마이너행 요청 거절')), 'mine', true, { ...fromRole(world, 'front'), bio: 'DFA' })
    }
    return
  }
  if (world.me.level !== 'MLB' || world.status[world.me.playerId].il) return // 그 사이 상황이 바뀌었으면 무효
  const st = world.status[world.me.playerId]
  if (world.forty[world.me.teamId].includes(world.me.playerId) && (optionsLeft(st) <= 0 || optionLimitReached(world, world.me.playerId))) { addNews(world,
    optionLimitReached(world, world.me.playerId) ? '시즌 옵션 5회 한도에 도달해 강등할 수 없습니다' : '옵션이 남지 않아 강등할 수 없습니다', 'mine', false, { ...fromRole(world, 'front'), bio: '' }); return }
  if (!moveMe(world, c.to, true)) return
  noteFront(world, 'demote')
  addNews(world, moveNews(world, 'demotion', ''), undefined, true, { bio: '' })
}

export function respondPosition(world: World, accept: boolean): void {
  const offer = world.me.pendingOffer
  if (!offer) return
  if (accept) { acceptCandidate(world, world.me.playerId, offer); capPraise(world, () => adjustTrust(world, 'manager', 2)); remember(world, 'manager', '포지션 권유를 받아들임') }
  else { declineCandidate(world); adjustTrust(world, 'manager', -3); remember(world, 'manager', '포지션 권유를 거절함') }
}

/** 은퇴하면 걸려 있던 협상·선택·트레이드는 없던 일이 되고 남은 돈을 받는다 */
function retire(world: World, reason: CareerEnd['reason']): void {
  // 비시즌 1주차에 나이를 먹은 뒤라면 마지막으로 뛴 시즌의 나이는 한 살 적다
  const grown = reason === 'age' || (world.phase === 'offseason' && world.offseasonWeek >= 2)
  world.me.end = { reason, ...stamp(world), age: myPlayer(world).age - (grown ? 1 : 0) }
  world.me.retired = true; world.me.freeAgent = false; world.me.talks = []; world.me.choice = null; world.me.pendingTrade = null
  payOutstanding(world)
}

export function requestRetire(world: World): void {
  retire(world, 'own')
  addNews(world, '미국 생활을 마치겠다고 알렸습니다', undefined, true, { bio: '미국 생활 마침' })
}

/** 정원을 늘리기 전의 저장은 모자란 만큼 새 선수를 채운다. 자리는 rebalanceOrg가 정한다 */
function fillOrg(world: World, teamId: string): void {
  const all = () => LEVELS.flatMap(l => world.clubs[clubKey(teamId, l)])
  const size = (pitcher: boolean) => all().filter(id => (world.players[id].position === 'P') === pitcher).length
  const want = (pitcher: boolean) => LEVELS.reduce((n, l) => n + (pitcher ? PITCHER_COUNT + EXTRA_SLOTS[l].pit : HITTER_SLOTS.length + EXTRA_SLOTS[l].hit), 0)
  const need = { hit: want(false) - size(false), pit: want(true) - size(true) }
  if (need.hit <= 0 && need.pit <= 0) return
  const rng = createRng(hashSeed(world.seed, 'fill', teamId, world.year))
  const names = new Set(Object.values(world.players).map(p => p.name))
  for (const level of [...LEVELS]) {
    const take = { hit: Math.max(0, Math.min(need.hit, EXTRA_SLOTS[level].hit)), pit: Math.max(0, Math.min(need.pit, EXTRA_SLOTS[level].pit)) }
    need.hit -= take.hit; need.pit -= take.pit
    for (const p of extraPlayers(rng, level, take, names)) {
      let id = p.id, n = 1
      while (world.players[id]) id = `${p.id}-${n++}`
      world.players[id] = { ...p, id }; world.status[id] = { ...freshStatus(), proSeasons: Math.max(0, p.age - 19) }
      minorContractOf(world, id)
      world.clubs[clubKey(teamId, level)].push(id)
    }
  }
}

/** 구단의 6개 클럽 선수를 다시 나눈다: 투수는 가치순으로 위 레벨부터, 야수는 포지션 슬롯별 최고. 내 선수는 자기 클럽에 그대로 있다. */
export function rebalanceOrg(world: World, teamId: string, fixed?: { mlb: string[]; myLevel?: Level }): void {
  fillOrg(world, teamId)
  // fixed는 시즌 배정: 메이저 명단은 그대로 두고 나머지를 나눈다. myLevel이 없으면 내 선수도 평가대로 앉힌다
  const free = !!fixed && !fixed.myLevel && !fixed.mlb.includes(world.me.playerId)
  const myId = free ? '' : world.me.playerId
  const myLevel = fixed?.mlb.includes(myId) ? 'MLB' : fixed?.myLevel ?? world.me.level
  const levels = [...LEVELS].reverse() // MLB → ROK
  const all = levels.flatMap(l => world.clubs[clubKey(teamId, l)])
  const pool = all.filter(id => id !== myId).map(id => world.players[id])
  // 레벨을 다시 나누는 값도 능력치와 성적(MLB 기준으로 맞춘다)
  const value = new Map(pool.map(p => [p.id, fixed ? campValue(world, p.id) : merit(world, p.id, 'MLB')]))
  const pit = pool.filter(p => p.position === 'P').sort((a, b) => value.get(b.id)! - value.get(a.id)!)
  const hit = pool.filter(p => p.position !== 'P')
  const mineHere = all.includes(myId)
  const myIsP = mineHere && world.players[myId].position === 'P'
  const slotsP = (l: Level) => PITCHER_COUNT + EXTRA_SLOTS[l].pit - (mineHere && myIsP && l === myLevel ? 1 : 0)
  // 필수 자리, 내야 1, 외야·지명타자 1, 나머지(null). 남는 자리는 구단이 가진 선수에 따라 팀마다 달라진다
  const myPos = mineHere ? world.players[myId].position : null
  const slotsH = (l: Level): (Position | Position[] | null)[] => {
    const list = [...CORE_SLOTS, INFIELD, OUTFIELD, ...Array<null>(HITTER_SLOTS.length + EXTRA_SLOTS[l].hit - CORE_SLOTS.length - 2).fill(null)]
    // 내 자리는 비운다. 포수면 포수 자리, 아니면 마지막 남는 자리
    if (mineHere && !myIsP && l === myLevel) list.splice(myPos === 'C' ? list.indexOf('C') : list.length - 1, 1)
    return list
  }
  const need = levels.reduce((n, l) => n + slotsP(l), 0)
  // 시즌 중 마이너 보충으로 영입한 만큼 넘치는 투수는 평가가 낮은 쪽부터 자유계약 풀로 돌려보낸다
  const keep = new Set(fixed?.mlb)
  for (let i = pit.length - 1; i >= 0 && pit.length > need; i--) {
    const { id } = pit[i], st = world.status[id]
    if (keep.has(id) || st.rule5 || st.il !== null) continue
    pit.splice(i, 1)
    for (const l of levels) { const c = world.clubs[clubKey(teamId, l)], at = c.indexOf(id); if (at >= 0) c.splice(at, 1) }
    removeFromForty(world, teamId, id)
    world.waivers = world.waivers.filter(w => w.id !== id)
    st.contract = null; st.faFrom = teamId; delete st.faTo
    rememberTeam(world, id, teamId)
    world.freeAgents.push(id)
  }
  if (pit.length !== need || hit.length !== levels.reduce((n, l) => n + slotsH(l).length, 0)) throw new Error(`구단 선수 구성이 맞지 않습니다: ${teamId}`)

  const next: Record<string, string[]> = {}
  // 시즌 배정에서 메이저 IL에 남는 선수는 마이너 자리에 또 앉히지 않는다
  const held = new Set(fixed ? world.clubs[clubKey(teamId, 'MLB')].filter(id => world.status[id].il !== null) : [])
  const take = (from: Player[], id: string) => from.splice(from.findIndex(p => p.id === id), 1)
  if (fixed) for (const id of fixed.mlb) if (id !== myId) take(world.players[id].position === 'P' ? pit : hit, id)
  for (const [i, l] of levels.entries()) {
    if (fixed && l === 'MLB') { next[clubKey(teamId, l)] = [...fixed.mlb, ...world.clubs[clubKey(teamId, l)].filter(id => world.status[id].il !== null)]; continue }
    const ids = pit.splice(0, slotsP(l)).map(p => p.id)
    /** 아래 레벨의 필수 자리와 내야·외야 최소 인원(5명)에 남겨 둘 선수는 남는 자리에 쓰지 않는다 */
    const below = levels.length - 1 - i
    const spare = (p: Player) => {
      const group = INFIELD.includes(p.position) ? INFIELD : OUTFIELD
      return p.position !== 'C' && hit.filter(x => x.position === p.position).length > CORE_SLOTS.filter(x => x === p.position).length * below
        && hit.filter(x => group.includes(x.position)).length > 5 * below
    }
    for (const slot of slotsH(l)) {
      const open = hit.filter(p => (slot === null ? spare(p) : Array.isArray(slot) ? slot.includes(p.position) && spare(p) : p.position === slot))
      const from = open.length ? open : hit
      const best = from.reduce((a, b) => (value.get(b.id)! > value.get(a.id)! ? b : a))
      hit.splice(hit.indexOf(best), 1); ids.push(best.id)
    }
    if (mineHere && l === myLevel) ids.push(myId)
    next[clubKey(teamId, l)] = ids.filter(id => !held.has(id))
  }
  Object.assign(world.clubs, next)
  syncForty(world, teamId)
}

function startNextSeason(world: World): void {
  const rng = worldRng(world)
  rollPitchStat(world); evolveRepertoires(world); resetSlump(world) // 구종 성적은 절반만 남기고, AI 투수의 구종을 한 해치 바꾼다
  closeSeason(world)
  world.year++; world.dayIndex = 0; world.phase = 'season'; world.offseasonWeek = 0
  world.scheduleSeed = Math.floor(rng.next() * 2 ** 32) >>> 0
  world.calendar = 3
  markOpening(world)
  world.schedule = buildSchedule(createRng(world.scheduleSeed), 3, world.year)
  for (const k of Object.keys(world.standings)) world.standings[k] = { w: 0, l: 0, rs: 0, ra: 0 }
  delete world.prev; delete world.short
  if (Object.keys(world.lg ?? {}).length) (world.lgPast ??= {})[world.year - 1] = world.lg!
  world.lg = {}
  delete world.lastStats
  delete world.played; delete world.left
  world.stats = {}; world.makeups = {}; world.madeUp = {}; world.postseason = null; world.allStars = null
  delete world.half; delete world.minorPost
  const { s1, s2, s3, s5 } = world.me.styleChanged, changed = s1 || s2 || s3 || s5 // 4축은 타석 폼이 아니라 적응 기간이 없다
  for (const [id, st] of Object.entries(world.status)) {
    st.fatigue = 0; st.availableFromDay = -99; st.lastStartDay = st.lastPitchDay = -99 // 부상 일수는 그대로 이어진다
    wearSeason(st) // 누적 피로는 비시즌에 대부분 풀린다
    delete st.qoFrom
    if (id === world.me.playerId && changed) st.adaptDays = 30
  }
  // AFL·WBC를 뛴 몸은 누적 피로가 남는다
  if (world.aflTired) { const st = world.status[world.me.playerId]; addWear(st, AFL.fatigue); delete world.aflTired }
  if (world.winterTired) { const st = world.status[world.me.playerId]; addWear(st, WINTER.fatigue); delete world.winterTired }
  if (world.intlTired) { const st = world.status[world.me.playerId]; addWear(st, INTL.wbcFatigue); delete world.intlTired }
  world.me.styleChanged = { s1: false, s2: false, s3: false }
  delete world.me.roleAsked; delete world.me.posAsked; delete world.me.offMet
  world.me.talks = []
  delete world.me.faRejected
  delete world.me.rehabStat
  delete world.me.spring
  delete world.me.camp
  markPpi(world)
}

/** 부르는 팀이 없는 FA는 은퇴한다. */
export function retireUnsigned(world: World, note: Note): void {
  retire(world, 'unsigned')
  note('retired', '계약해 주는 팀이 없어 미국에서의 야구가 끝났습니다')
}

/** 다음 시즌 전까지 FA로 남았으면 최고 연봉 제안을 받아들이고, 부르는 팀이 없으면 은퇴한다. */
function settleFreeAgent(world: World, note: Note, events: CareerEvent[]): void {
  if (!faOffers(world).length) openFreeAgency(world)
  const offers = faOffers(world)
  if (!offers.length) return retireUnsigned(world, note)
  signWith(world, offers.reduce((a, b) => (b.terms.salaryK > a.terms.salaryK ? b : a)).teamId)
  events.push({ kind: 'news', text: world.news[world.news.length - 1].text })
}

function noteRule5(world: World, note: Note, events: CareerEvent[]): void {
  const mine = world.me.teamId
  for (const { id, from, to } of runRule5(world)) {
    const name = world.players[id].name
    if (id === world.me.playerId) note('trade', `룰5 지명: ${teamDisplayName(to, 'MLB')}로 옮깁니다`, undefined, undefined, { text: `룰5 지명: ${teamDisplayName(from, 'MLB')} → ${teamDisplayName(to, 'MLB')} — ${name}` })
    else if (to === mine) { note('news', `룰5 지명 영입: ${name}`); tagTransfer(world, '룰5 지명'); notMine(events) }
    else if (from === mine) { note('news', `룰5 지명 이탈: ${name} (${teamDisplayName(to, 'MLB')})`); tagTransfer(world, '룰5 지명'); notMine(events) }
  }
  // 마이너 단계: 메이저 단계 뒤에 남은 자격자 중 보호 밖 선수를 뽑는다. 내가 메이저 단계에서 옮겼으면 새 구단 기준으로 알린다
  const now = world.me.teamId
  for (const { id, from, to, rank } of runMinorRule5(world)) {
    const name = world.players[id].name
    if (id === world.me.playerId) note('trade', withChecks(`룰5 지명(마이너 단계): ${teamDisplayName(to, 'AAA')}로 옮깁니다`, check('✕', `조직 내 룰5 자격자 중 평가 ${rank}위로 보호 ${RULE5_RESERVE}명 밖`)), undefined, undefined,
      { text: `룰5 지명(마이너 단계): ${teamDisplayName(from, 'MLB')} → ${teamDisplayName(to, 'MLB')} — ${name}` })
    else if (to === now) { note('news', `룰5 지명 영입(마이너 단계): ${name}`); tagTransfer(world, '룰5 지명'); notMine(events) }
    else if (from === now) { note('news', `룰5 지명 이탈(마이너 단계): ${name} (${teamDisplayName(to, 'MLB')})`); tagTransfer(world, '룰5 지명'); notMine(events) }
  }
}


/** 시즌이 끝나면 첫 주 앞에 애리조나 가을 리그 명단이 나온다. 내가 뽑히면 true */
function aflNotice(world: World, events: CareerEvent[]): boolean {
  const picks = selectAfl(world), mine = picks[world.me.teamId]
  postByClub(world, 'AFL 차출 명단', Object.entries(picks).flatMap(([teamId, ids]) => ids.map(id => ({ id, teamId, text: playerLabel(world, id) }))))
  // AFL에 뽑힌 해에는 윈터리그에 초청받지 않는다(거절해도)
  if (!world.me.freeAgent && mine.includes(world.me.playerId)) { createAfl(world, picks); world.winterDone = world.year; events.push({ kind: 'news', text: 'AFL 명단에 뽑혔습니다' }); return true }
  world.aflDone = world.year
  events.push({ kind: 'news', text: 'AFL에 보낼 유망주를 발표했습니다', from: 'front', title: 'AFL 명단 발표', roster: rosterLines(world, mine) })
  return false
}

/** AFL에 뽑히지 않은 해의 윈터리그 초청. 40인 보호 전이라 성적이 그 판단에 들어간다. 초청받으면 true */
function winterNotice(world: World, note: Note): boolean {
  world.winterDone = world.year
  const invite = winterInvite(world)
  if (!invite) return false
  const { name } = LEAGUES[invite.league]
  if (invite.blocked) { note('news', withChecks(`구단이 ${name} 참가를 허락하지 않았습니다`, check('✕', invite.blocked)), 'front'); return false }
  createWinter(world, invite.league)
  note('news', `${name}의 초청을 받았습니다`)
  return true
}

/** 이번 주에 열리는 국제 대회가 있으면 명단을 내고 처리한다. 내가 발탁되면 true */
function internationalNotice(world: World, note: Note, events: CareerEvent[]): boolean {
  const due = dueTournament(world)
  if (due) {
    const { rosters } = createTournament(world, due)
    const owner = ownerMap(world)
    postByClub(world, `${TOURNAMENT_KO[due]} 국가대표 차출 명단`, Object.entries(rosters).flatMap(([nation, ids]) =>
      (ids ?? []).filter(id => owner.has(id)).map(id => ({ id, teamId: owner.get(id)!, text: `${NATIONALITY_KO[nation as Nationality]}: ${playerLabel(world, id)}` }))))
    const why = clubRefusal(world, due)
    if (why) {
      const ids = intlSideIds(world), at = ids.indexOf(world.me.playerId)
      if (at >= 0) ids.splice(at, 1)
      note('news', withChecks(`구단이 ${TOURNAMENT_KO[due]} 대표팀 차출을 거부했습니다`, check('✕', why)), 'front')
    }
    if (intlSideIds(world).includes(world.me.playerId)) { events.push({ kind: 'news', text: '대표팀에 발탁됐습니다' }); return true }
    // 뽑히지 않았어도 명단은 보여 준다(대회를 끝내면 임시 선수가 지워지니 먼저 적는다)
    events.push({ kind: 'news', text: `${TOURNAMENT_KO[due]} 대표팀 명단이 발표됐습니다`, from: 'front', title: `${TOURNAMENT_KO[due]} 명단 발표`, roster: rosterLines(world, intlSideIds(world)) })
    events.push(...concludeIntl(world))
  }
  return false
}

/**
 * 새 비시즌 주의 화면이 뜨기 전에 AFL·대표팀 명단을 낸다. 주를 넘기는 도중에 내면 다녀온 뒤 같은 주가 다시 나온다.
 * 내가 뽑혀 그 주를 미뤄야 하면 true
 */
export function weekNotices(world: World, note: Note, events: CareerEvent[]): boolean {
  if (world.me.retired) return false
  if (world.offseasonWeek === 0 && world.aflDone !== world.year && aflNotice(world, events)) return true
  if (world.offseasonWeek === 0 && world.winterDone !== world.year && winterNotice(world, note)) return true
  return internationalNotice(world, note, events)
}

/** 시장: 4주차부터 FA 영입, 윈터미팅부터 트레이드(윈터미팅 주만 여러 건) */
function market(world: World, week: number): void {
  if (week >= TRADE_OPEN_WEEK) runTrades(world, week === OFFSEASON.meetings ? TRADES_PER_CHECK : 1)
  withdrawOffers(world, runFreeAgency(world).signed)
}

/** 1주차: 선수 성장, 은퇴, 계약 정산 */
function weekContracts(world: World, note: Note, events: CareerEvent[]): void {
  seasonLean(world)   // 올해와 지난해를 견준 성향 사건(주전·시장 가치·성적 등)
  denyRequests(world)   // 성사되지 않은 트레이드 요청은 불만이 된다
  trackTenure(world)   // 계약 정산 전에 AI 선수의 소속 기간을 갱신한다(이적 성향)
  growWorld(world)
  if (forceRetire(myPlayer(world))) { retire(world, 'age'); note('retired', '더 이상 선수 생활을 이어가기 어렵습니다. 미국에서의 야구를 마칩니다') }
  const c = settleContracts(world)
  if (world.me.choice?.kind === 'option' || world.me.choice?.kind === 'optout') note('offer', world.me.choice.kind === 'option' ? '옵션을 행사할지 정해야 합니다. 다음 주까지 답하지 않으면 옵션 연봉이 시장 가치 이상일 때만 행사합니다'
    : '옵트아웃으로 FA가 될 수 있습니다. 다음 주까지 답하지 않으면 계약을 유지합니다')
  if (world.me.choice?.kind === 'qo') note('offer', '구단이 퀄리파잉 오퍼를 제시했습니다. 다음 주까지 답하지 않으면 거절합니다')
  if (world.me.talks.some(t => t.kind === 'arbitration' && t.state === 'open')) note('offer', '구단이 연봉 조정 금액을 제출했습니다')
  if (isFreeAgent(world)) { note('news', 'FA 자격을 얻었습니다'); tagTransfer(world, 'FA 자격'); Object.assign(world.news.at(-1)!, { turning: true, bio: 'FA 자격 획득' }) }
  if (!world.me.retired) { note('news', `계약 정산: 재계약 ${c.renewed.length}명, 연봉 조정 ${c.arbitrated.length}명, 논텐더 ${c.nonTendered.length}명, FA ${c.freeAgents.length}명`); tagTransfer(world, '계약 정산'); notMine(events) }
}

/** 3주차: 나이 든 선수 방출, 조직 재편, FA 제안이나 프런트 면담 */
async function weekReorg(world: World, decisions: Decisions, note: Note): Promise<void> {
  releaseAged(world)
  for (const t of TEAMS) rebalanceOrg(world, t.id)
  postAiPlayers(world)   // 해외 프로 선수의 포스팅 공시: FA 시장이 열리기 전
  for (const c of reviewCoaches(world)) {   // 코치 교체: 내 구단만 알린다(성향은 알리지 않는다)
    if (c.teamId !== world.me.teamId || world.me.level !== 'MLB') continue   // 마이너에 있으면 내 코치는 그대로다
    thanksCoach(world, c.fired); welcomeCoach(world, c.hired)
    world.me.pendingPitch = null; delete world.me.pitchOfferedAt   // 옛 코치의 제안은 거둔다
    note('news', `코치가 바뀌었습니다: ${c.fired} → ${c.hired}`, 'coach')
  }
  const p = myPlayer(world)
  if (isFreeAgent(world)) {
    const n = openFreeAgency(world).length
    if (n) note('offer', `${n}개 구단이 FA 계약을 제안했습니다`)
  } else if (!world.status[p.id].il) {
    const r = await decisions.front({ player: p, level: world.me.level, perfBonus: moveBonus(world), age: p.age, canTrade: canTradeMe(world), day: world.year, move: protectedMove(world) })
    applyFront(world, r.move, r.line, note)
  }
}

/** 윈터미팅 주: 마이너 FA, 룰5, 시장 */
function weekMeetings(world: World, note: Note, events: CareerEvent[], week: number): void {
  protectProspects(world)
  const { moved } = runMinorFa(world)
  note('news', `마이너 FA: ${moved}명이 팀을 옮겼습니다`); tagTransfer(world, '마이너 FA'); notMine(events)
  if (!world.me.freeAgent && !world.me.retired && !world.me.choice && minorFaEligible(world, world.me.playerId)) {
    world.me.choice = { kind: 'minorFA' }
    note('consent', '마이너 FA 자격이 생겼습니다. 답하지 않으면 팀에 남습니다')
  }
  noteRule5(world, note, events) // 3주차 조직 재편 뒤라야 룰5 선수가 MLB에 남는다
  market(world, week)
}

/** 겨울 주: 포지션 권유, 시장, 국제 계약, 연장 제안, 마지막 FA 제안 */
async function weekWinter(world: World, decisions: Decisions, note: Note, events: CareerEvent[], week: number, last: number): Promise<void> {
  const p = myPlayer(world)
  const candidates = p.position === 'P' || world.me.pendingOffer ? [] : positionCandidates(world, p.id)
  const advice = await askPositionOffer(world, decisions, candidates)
  if (advice) note('positionOffer', advice)
  if (p.position === 'P' && !world.me.pendingPitch) { // 비시즌에는 간격 없이 한 번 권한다
    const c = pitchCandidate(world)
    if (c) { world.me.pendingPitch = c; world.me.pitchOfferedAt = absDay(world); remember(world, 'coach', '구종 습득·포기를 권함'); note('pitchOffer', pitchOfferLine(c), 'coach') }
  }
  market(world, week)
  returnUnsignedPosted(world)
  const intl = runIntlSigning(world).filter(x => x.teamId === world.me.teamId), signed = intl.length
  welcomeIntl(world, intl.map(x => x.id))
  note('news', `국제 계약: ${teamDisplayName(world.me.teamId, 'MLB')}가 신인 ${signed}명과 계약했습니다`); tagTransfer(world, '국제 계약'); notMine(events) // 구단 이름은 모두 모음으로 끝난다
  if (offerExtension(world)) note('offer', '구단이 연장 계약을 제안했습니다')
  if (isFreeAgent(world)) {
    openFreeAgency(world, last)
    const n = faOffers(world).length // 이미 열린 제안은 openFreeAgency가 돌려주지 않는다
    note('offer', n ? `아직 계약하지 않았습니다. ${n}개 구단이 마지막 FA 제안을 보냈습니다. 개막까지 서명하지 않으면 연봉이 가장 높은 제안과 계약합니다`
      : '지금 관심을 보이는 구단이 없습니다. 이대로 계약하지 못하면 선수 생활이 끝날 수 있습니다')
  }
}

/**
 * 새 게임에서 내 선수가 들어오기 전의 겨울(2주차 계약 정산부터 1월까지). advanceWeek에서 리그가 하는 일만 돈다.
 * 시상·AFL(1주차)은 지난 시즌이 없어 건너뛴다. 끝나면 offseasonWeek는 겨울 주 다음이다
 */
export async function leagueWinter(world: World): Promise<void> {
  const events: CareerEvent[] = [], note = noteInto(world, events)
  for (let week = 1; week <= OFFSEASON.winter; week++) {
    world.offseasonWeek = week
    growWeek(world)
    settleWaivers(world, note, { all: true })
    if (week === 1) { growWorld(world); settleContracts(world) }
    else if (week === 2) { releaseAged(world); for (const t of TEAMS) rebalanceOrg(world, t.id); postAiPlayers(world) }
    else if (week === OFFSEASON.meetings) { protectProspects(world); runMinorFa(world); runRule5(world); runMinorRule5(world); market(world, week) }
    else if (week === OFFSEASON.winter) { market(world, week); returnUnsignedPosted(world); runIntlSigning(world) }
    else if (week > 2) market(world, week)
    fixNumbers(world)
    await new Promise(r => setTimeout(r)) // 브라우저가 화면을 그릴 틈을 준다
  }
  world.offseasonWeek = OFFSEASON.winter + 1
}

/** 개막 26인을 정하고 내 구단의 마이너를 다시 나눈다. 내 구단은 올봄 성적으로, 다른 구단은 평가에 무작위 봄 컨디션을 더해 고른다 */
function openingDay(world: World, note: Note, events: CareerEvent[]): void {
  const mine = world.me.teamId, id = world.me.playerId, from = world.me.level, rng = worldRng(world)
  const camp = world.me.camp?.list ?? campRoster(world)
  const away = world.me.freeAgent // FA면 명단에 남아 있어도 옮기지 않는다
  for (const t of TEAMS) {
    const club = (l: Level) => world.clubs[clubKey(t.id, l)]
    const pool = [...new Set([...club('MLB'), ...world.forty[t.id], ...(t.id === mine ? camp : club('AAA'))])]
      .filter(x => world.players[x] && world.status[x].il === null && LEVELS.some(l => club(l).includes(x)))
    const all = LEVELS.flatMap(club)
    // AI 구단도 젊은 선수에게 나이 가산점을 준다(시즌 중 승격과 같게): 봄 경쟁에서 쉽게 밀려나지 않고 자리를 잡는다
    const value = new Map(all.map(x => [x, t.id === mine ? campValue(world, x) : merit(world, x, 'MLB') + youthBonus(world.players[x].age) + rng.next() * 8 - 4]))
    const frozen = (x: string) => x === id && !!away
    const picked = pickActive(world, pool.filter(x => !frozen(x) || club('MLB').includes(x)), x => value.get(x)!,
      x => frozen(x) || !!world.status[x].rule5 || !!world.status[x].contract?.noDemotion || (mayRefuse(world.status[x]) && !badlyPlaying(world, x)))
    setActive(world, t.id, picked, x => value.get(x)!)
  }
  settleWaivers(world, note, { all: true })
  const org = world.me.teamId // 웨이버로 팀이 바뀔 수 있다
  if (org !== mine) { rebalanceOrg(world, mine, { mlb: world.clubs[clubKey(mine, 'MLB')].filter(x => world.status[x].il === null) }); return }
  const mlb = world.clubs[clubKey(org, 'MLB')].filter(x => world.status[x].il === null)
  openingRoster(world, mlb)
  if (away || mlb.includes(id)) rebalanceOrg(world, org, { mlb, myLevel: world.me.level })
  else {
    // 먼저 평가대로 앉혀 보고, 내 선수는 지금에서 한 단계까지만 옮긴다
    const clubs = { ...world.clubs }, forty = [...world.forty[org]]
    rebalanceOrg(world, org, { mlb })
    const to = LEVELS.findIndex(l => world.clubs[clubKey(org, l)].includes(id))
    Object.assign(world.clubs, clubs); world.forty[org] = forty
    const at = from === 'MLB' ? LEVELS.indexOf('AAA') : LEVELS.indexOf(from)
    const level = LEVELS[Math.max(at - (from === 'MLB' ? 0 : 1), Math.min(at + (from === 'MLB' ? 0 : 1), LEVELS.indexOf('AAA'), to))]
    world.me.level = level
    rebalanceOrg(world, org, { mlb, myLevel: level })
  }
  if (away) return
  const level = world.me.level, up = level === 'MLB'
  if (up && from !== 'MLB') { signMajor(world); noteFront(world, 'promote') }
  const push = (kind: CareerEvent['kind'], title: string, text: string, ids: string[]) => {
    note(kind, text, 'front')
    Object.assign(events.at(-1)!, { title, roster: rosterLines(world, ids) })
  }
  push(up === (from === 'MLB') ? 'news' : up ? 'promotion' : 'demotion', '개막 로스터 발표',
    up ? '개막 로스터 26인이 발표됐습니다. 명단에 들었습니다.' : '개막 로스터 26인이 발표됐습니다. 명단에 들지 못했습니다.', mlb)
  push('news', '시즌 배정 발표', `${teamDisplayName(org, level)}에서 시즌을 시작합니다.`, world.clubs[clubKey(org, level)])
}

/** 마지막 주: 내 FA 확정, AI 마지막 라운드, 개막 로스터, 다음 시즌 시작 */
function weekOpening(world: World, note: Note, events: CareerEvent[]): void {
  // 내 FA를 먼저 정한다. AI의 마지막 라운드가 자리와 예산을 채우면 부르는 팀이 없어진다
  if (isFreeAgent(world)) settleFreeAgent(world, note, events)
  withdrawOffers(world, runFreeAgency(world, { final: true }).signed)
  if (world.me.retired) return
  openingDay(world, note, events)
  trimPool(world) // 개막 명단에서 웨이버로 밀려난 선수까지 풀 상한에 맞춘다
  startNextSeason(world)
  note('phase', `${world.year}년 시즌이 시작됩니다`); notMine(events) // 일정이 이미 알린다. 소식함에만 남긴다
  offerMinorOptout(world, note)
}


/** 비시즌 한 주(0~19). 협상 마감·웨이버·시장은 매주, 정해진 일은 그 주에 돈다. */
export async function advanceWeek(world: World, decisions: Decisions, train?: () => void): Promise<CareerEvent[]> {
  const events = await advanceWeekInner(world, decisions, train)
  fixNumbers(world)
  return events
}

async function advanceWeekInner(world: World, decisions: Decisions, train?: () => void): Promise<CareerEvent[]> {
  if (world.me.retired || world.phase !== 'offseason') return []
  if (world.intl || world.afl) return [] // 대회·AFL이 끝나기 전에는 주를 넘기지 않는다
  const events: CareerEvent[] = []
  const note = noteInto(world, events)
  if (weekNotices(world, note, events)) return events // 예전 저장처럼 아직 안 낸 명단이 있을 때
  const week = world.offseasonWeek, last = OFFSEASON.weeks - 1
  train?.() // 이번 주 훈련이 이번 주 성장에 들어간다. 대회·AFL로 주가 멈추면 여기까지 오지 않는다
  passEarlyCampWeek(world)
  growWeek(world)
  events.push(...closeTalks(world, week))
  // 답이 없는 선택은 3주차(FA 제안을 열기 전)와 마지막 주에 확정한다. 웨이버 정산 앞이라야 이번 주에 생긴 outright 선택이 남는다
  if (week === 2 || week === last) {
    const arbOpen = () => world.me.talks.some(t => t.kind === 'arbitration' && t.state === 'open')
    const had = arbOpen()
    defaultChoice(world)
    if (week === 2 && !had && arbOpen()) note('offer', '구단이 연봉 조정 금액을 제출했습니다')
  }
  settleWaivers(world, note, { all: true }) // 지난주 DFA를 결판낸다(성장·은퇴·시즌 시작 전에 대기열이 빈다)
  if (week === OFFSEASON.rules) { const e = ruleOf(world.seed, world.year + 1).event; if (e) { const text = ruleNews(e, world.year + 1); addNews(world, text, 'office', false,
    { title: `${world.year + 1}시즌 경기 환경 지침 통보` }); events.push({ kind: 'news', text }) } } // 다음 시즌부터 적용된다
  if (week === OFFSEASON.camp && !world.me.campDay) openCamp(world)
  if (week === OFFSEASON.camp) aiExtensions(world)   // 스프링캠프 무렵의 AI 연장 계약
  const hurtBefore = !!world.status[world.me.playerId].injury
  finishCampWeek(world) // 하루씩 치르지 않고 남은 경기(경기 결과는 일정에서 보여 주니 알림은 없다)
  await bodyCheck(world, decisions, hurtBefore, note, events)

  if (week === 0) {
    note('news', `${world.year}년 시상식이 끝났습니다`); notMine(events)
    if (!world.me.retired && promoteAgent(world)) note('news', `처음 뵙겠습니다, ${world.me.agent.name}입니다. 이제부터 제가 ${agentPerks(world).title} 에이전트로 계약을 맡겠습니다.`, 'agent')
  }
  else if (week === 1) {
    weekContracts(world, note, events)
  } else if (week === 2) {
    await weekReorg(world, decisions, note)
  } else if (week === OFFSEASON.meetings) {
    weekMeetings(world, note, events, week)
  } else if (week === OFFSEASON.winter) {
    await weekWinter(world, decisions, note, events, week, last)
  } else if (week === last) {
    weekOpening(world, note, events)
    return events
  } else if (week > 2) {
    if (week === OFFSEASON.council) holdMeetings(world, 'winter') // FA 시장이 열리기 전에 구단 회의: 방침이 이번 겨울 영입에 반영된다
    market(world, week)
  }
  world.offseasonWeek++
  announceAwards(world, world.offseasonWeek)
  weekNotices(world, note, events)
  return events
}
