import type { Position } from '../sim/types'
import { createRng, hashSeed } from '../sim/rng'
import { agentPerks, promoteAgent } from './agents'
import { defaultChoice, offerMinorOptout } from './choices'
import { moveBonus, perfBonus } from './perf'
import { LEVELS, NATIONALITY_KO, teamDisplayName, TEAMS, type Level, type Nationality } from '../data/teams'
import { BASE_DIST, BATTER_STYLES, PITCHER_STYLES } from '../sim/styles'
import { MENTAL_STYLES } from './style'
import type { CareerStyle } from './world'
import type { BatterStyles, PitcherStyles, Player } from '../sim/types'
import { noteFront, adjustTrust, remember } from '../npc/state'
import type { Decisions } from './decisions'
import { aflBonus, createAfl, selectAfl } from './afl'
import { rosterLines } from './roster-lines'
import { concludeIntl, TOURNAMENT_KO } from './intl/offseason'
import { clubRefusal, dueTournament } from './intl/roster'
import { createTournament, intlSideIds } from './intl/tournament'
import { isTurning, notMine, type CareerEvent } from './events'
import { runIntlSigning } from './draft'
import { extraPlayers, jitterDist } from './generate'
import { forceRetire, growWeek, growWorld, releaseAged } from './growth'
import { seasonScore } from './perf'
import { hitterValue, overall, pitcherValue } from './overall'
import { acceptCandidate, declineCandidate, positionCandidates } from './positions'
import { clubLog, stintLog } from './form'
import { buildSideFrom, rotationOf } from './lineup'
import { CORE_SLOTS, EXTRA_SLOTS, HITTER_SLOTS, INFIELD, OUTFIELD, MIN_SALARY_K, MOVE_MIN_GAMES, IDLE_DEMOTE, PITCHER_COUNT, PROMOTE_MIN_GAMES, MLB_PROMOTE_MARGIN, AFL, INTL, OFFSEASON, TRADES_PER_CHECK, UNPLAYED_TRADE_P } from './rules'
import { ruleNews, ruleOf } from './env'
import { buildSchedule } from './schedule'
import { majorRival, openCamp, openingRoster, springWeek } from './spring'
import { runFreeAgency } from './gm-ai'
import { payOutstanding } from './money'
import { markPpi } from './ppi'
import { canTradeMe, runTrades, tradeMe } from './trade'
import { settleContracts } from './contracts'
import { closeTalks, faOffers, isFreeAgent, offerExtension, openFreeAgency, signWith, withdrawOffers } from './my-contract'
import { minorFaEligible, runMinorFa } from './minorfa'
import { protectProspects, returnRule5, runRule5 } from './rule5'
import { dfa, settleWaivers } from './waivers'
import { addToForty, canSendDown, optionsLeft, syncForty } from './roster'
import { announceAwards } from './awards'
import { fromRole, ownerMap, playerLabel, postByClub } from './news'
import { addNews, clubKey, freshStatus, statOf, worldRng, type World } from './world'

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x))
export { perfBonus }
const me = (w: World): Player => w.players[w.me.playerId]

/** 내 선수를 같은 구단의 다른 레벨로 옮긴다. 목표 레벨에서 같은 종류 중 overall이 가장 낮은 선수와 자리를 맞바꾼다. */
export function moveMe(world: World, to: Level, consented = false): void {
  const id = world.me.playerId
  if (world.status[id].il) throw new Error('부상자 명단 중에는 이동할 수 없습니다')
  const wasMlb = world.me.level === 'MLB'
  if (LEVELS.indexOf(to) < LEVELS.indexOf(world.me.level)) {
    const c = canSendDown(world, id)
    // 옵션 소진은 동의로도 우회할 수 없다(canSendDown의 사유 순서와 무관하게 직접 확인)
    const noOption = wasMlb && world.forty[world.me.teamId].includes(id) && optionsLeft(world.status[id]) === 0
    if (!c.ok && (!consented || noOption)) throw new Error('마이너로 내릴 수 없습니다')
  }
  const from = clubKey(world.me.teamId, world.me.level), target = clubKey(world.me.teamId, to)
  const isP = world.players[id].position === 'P'
  const pool = world.clubs[target].filter(x => x !== id && !world.status[x].rule5 && !world.waivers.some(w => w.id === x) && (world.players[x].position === 'P') === isP && world.status[x].il === null)
  const swap = pool.reduce((a, b) => (overall(world.players[b]) < overall(world.players[a]) ? b : a))
  world.clubs[from][world.clubs[from].indexOf(id)] = swap
  world.clubs[target][world.clubs[target].indexOf(swap)] = id
  world.me.level = to
  // 40인 불변식: MLB로 오른 쪽(나 또는 맞바꾼 상대)을 40인에 넣는다. 내려간 쪽의 소속은 그대로.
  if (to === 'MLB') {
    addToForty(world, world.me.teamId, id)
    if (world.status[id].contract?.minor) world.status[id].contract = { salaryK: MIN_SALARY_K, yearsLeft: 1 }
    if (world.me.choice?.kind === 'outright' || world.me.choice?.kind === 'minorOptout' || world.me.choice?.kind === 'minorFA') world.me.choice = null // MLB 계약을 지난 거부권으로 버리지 못하게
  } else if (wasMlb) addToForty(world, world.me.teamId, swap)
}

/** 방금 남긴 소식을 이적시장 화면으로 보낸다. */
const tagTransfer = (world: World, tag: string) => { const n = world.news.at(-1)!; n.kind = 'transfer'; n.tag = tag }

/** 메이저에 내 자리를 차지할 만한가: 같은 포지션(없으면 야수 전체)에서 가장 약한 선수보다 MLB_PROMOTE_MARGIN 이상 나아야 한다. */
function beatsMajorLeaguer(world: World): boolean {
  const rival = majorRival(world)
  return !rival || overall(me(world)) + moveBonus(world) >= overall(rival) + MLB_PROMOTE_MARGIN
}

/** to 레벨에 가면 뛸 자리가 있는가: 타자는 선발 라인업, 투수는 선발 로테이션이나 마무리·필승조에 들어야 한다. */
function hasSpot(world: World, to: Level): boolean {
  const { playerId: id, teamId } = world.me, mine = world.players[id], isP = mine.position === 'P'
  const club = world.clubs[clubKey(teamId, to)]
  const same = club.filter(x => (world.players[x].position === 'P') === isP && world.status[x].il === null)
  // moveMe처럼 같은 종류의 가장 약한 선수와 자리를 바꾼 라인업을 짜 본다. 날짜 998은 감독 지시·휴식이 걸리지 않는 날
  const swap = same.reduce((a, b) => (overall(world.players[b]) < overall(world.players[a]) ? b : a))
  const st = world.status[id], fatigue = st.fatigue
  st.fatigue = 0
  const ids = [...club.filter(x => x !== swap), id]
  const side = buildSideFrom(world, ids, teamId, 998)
  st.fatigue = fatigue
  if (!isP) return side.lineup.some(s => s.player.id === id)
  return rotationOf(world, ids).some(p => p.id === id) || side.plan.closerId === id || side.plan.setupIds.includes(id)
}

/** 올라간 뒤(또는 지금 클럽에서) 거의 못 뛰고 있는가. 스스로 쉰 날은 세지 않는다. */
function idle(world: World): boolean {
  const { games, most } = IDLE_DEMOTE[world.players[world.me.playerId].position === 'P' ? 'pitcher' : 'hitter']
  const recent = stintLog(world).filter(e => !e.sat).slice(-games)
  return recent.length >= games && recent.filter(e => e.played).length <= most
}

/** 시즌 중 구단이 먼저 하는 트레이드. 지금 클럽에서 뛴 경기가 모자라면 드물게만 한다(없는 일은 아니다). */
export function frontTradeAllowed(world: World): boolean {
  const kind = world.players[world.me.playerId].position === 'P' ? 'pitcher' : 'hitter'
  return clubLog(world).filter(e => e.played).length >= MOVE_MIN_GAMES[kind] || worldRng(world).next() < UNPLAYED_TRADE_P
}

/** 프런트 결정을 내 선수에게 적용한다. 강등이 막히면 동의 요청이나 소식으로 돌린다. */
export function applyFront(world: World, move: 'promote' | 'demote' | 'hold' | 'trade', line: string, note: (kind: CareerEvent['kind'], text: string, from?: CareerEvent['from'], veto?: true) => void): void {
  if (world.status[world.me.playerId].il || world.waivers.some(w => w.id === world.me.playerId)) return
  // 거의 못 뛰는 선수는 자리만 차지하므로 내려보낸다. 옵션이 없거나 룰5라 잃게 되는 경우는 두고 본다
  let benched = false
  if (move !== 'trade' && world.phase === 'season' && world.me.level !== 'ROK' && !world.expanded?.includes(world.me.playerId) && idle(world)) {
    const c = canSendDown(world, world.me.playerId)
    if (c.ok || (c.reason !== 'rule5' && c.reason !== 'option')) { benched = true; move = 'demote'; line = '출전 기회를 주려고 내려보냅니다.' }
  }
  // 뛰어 보지 않은 선수는 능력치만으로 올리거나 내리지 않는다(규칙·LLM 결정 모두)
  if (!benched && (move === 'promote' || move === 'demote')) {
    const kind = world.players[world.me.playerId].position === 'P' ? 'pitcher' : 'hitter'
    const here = clubLog(world).filter(e => e.played).length
    if (move === 'demote' && here < MOVE_MIN_GAMES[kind]) return
    if (move === 'promote') {
      // 같은 레벨에서 지난 해에 뛴 경험도 센다
      const career = (world.me.splits ?? []).filter(s => s.level === world.me.level).reduce((n, s) => n + s.stat.g, 0)
      if (Math.max(here, career) < PROMOTE_MIN_GAMES[kind][world.me.level]) return
      if (world.me.level === 'AAA' && !beatsMajorLeaguer(world)) return
      const next = LEVELS[LEVELS.indexOf(world.me.level) + 1]
      if (next && !hasSpot(world, next)) return
    }
  }
  const i = LEVELS.indexOf(world.me.level)
  const shown = () => teamDisplayName(world.me.teamId, world.me.level)
  if (move === 'promote' && i < LEVELS.length - 1) { moveMe(world, LEVELS[i + 1]); noteFront(world, 'promote'); note('promotion', `${shown()}로 승격했습니다. ${line}`, 'front') }
  else if (move === 'demote' && i > 0) {
    const c = canSendDown(world, world.me.playerId)
    if (c.ok) { moveMe(world, LEVELS[i - 1]); noteFront(world, 'demote'); note('demotion', `${shown()}로 내려갑니다. ${line}`, 'front') }
    else if (c.reason === 'rule5') {
      const from = world.status[world.me.playerId].rule5!.from
      if (returnRule5(world, world.me.playerId)) note('demotion', `룰5 의무를 채우지 못해 ${teamDisplayName(from, 'MLB')}로 돌아갑니다`, 'front')
    }
    else if (c.reason === 'option') { dfa(world, world.me.teamId, world.me.playerId); note('dfa', `옵션이 남지 않아 40인에서 제외(DFA)됐습니다. ${line}`, 'front') }
    else if (!world.me.pendingConsent) { world.me.pendingConsent = { to: LEVELS[i - 1], reason: c.reason }; note('consent', '프런트가 마이너행을 요청합니다. 동의가 필요합니다', 'front') }
  } else if (move === 'trade' && !world.me.pendingTrade) {
    const t = tradeMe(world)
    if (t?.pending) note('consent', `${teamDisplayName(t.to, world.me.level)} 트레이드를 추진합니다. 거부권이 있어 동의가 필요합니다`, 'front', true)
    else if (t) note('trade', `${teamDisplayName(t.to, world.me.level)}로 트레이드됐습니다. ${line}`, 'front')
    else note('news', '받겠다는 팀이 없습니다')
  }
}

/** 동의 요청에 답한다. 수락하면 강등하고, 거절하면 이동 없이 프런트 신뢰도가 1 내려간다. */
export function respondConsent(world: World, accept: boolean): void {
  const c = world.me.pendingConsent
  if (!c) return
  world.me.pendingConsent = null
  if (!accept) { adjustTrust(world, 'front', -1); remember(world, 'front', '마이너행 요청을 거절함'); addNews(world, '마이너행 요청을 거절했습니다', 'mine', false, fromRole(world, 'front')); return }
  if (world.me.level !== 'MLB' || world.status[world.me.playerId].il) return // 그 사이 상황이 바뀌었으면 무효
  const st = world.status[world.me.playerId]
  if (world.forty[world.me.teamId].includes(world.me.playerId) && optionsLeft(st) === 0) { addNews(world, '옵션이 남지 않아 강등할 수 없습니다', 'mine', false, fromRole(world, 'front')); return }
  moveMe(world, c.to, true); noteFront(world, 'demote')
  addNews(world, `${teamDisplayName(world.me.teamId, world.me.level)}로 내려갑니다. 동의했습니다`, undefined, true)
}

export function respondPosition(world: World, accept: boolean): void {
  const offer = world.me.pendingOffer
  if (!offer) return
  if (accept) { acceptCandidate(world, world.me.playerId, offer); adjustTrust(world, 'manager', 2); remember(world, 'manager', '포지션 권유를 받아들임') }
  else { declineCandidate(world); adjustTrust(world, 'manager', -3); remember(world, 'manager', '포지션 권유를 거절함') }
}

export function requestRetire(world: World): void {
  world.me.retired = true; world.me.freeAgent = false; world.me.talks = []; world.me.choice = null; world.me.pendingTrade = null
  payOutstanding(world)
  addNews(world, '은퇴를 선언했습니다', undefined, true)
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
      world.clubs[clubKey(teamId, level)].push(id)
    }
  }
}

/** 구단의 6개 클럽 선수를 다시 나눈다: 투수는 가치순으로 위 레벨부터, 야수는 포지션 슬롯별 최고. 내 선수는 자기 클럽에 그대로 있다. */
export function rebalanceOrg(world: World, teamId: string): void {
  fillOrg(world, teamId)
  const myId = world.me.playerId
  const levels = [...LEVELS].reverse() // MLB → ROK
  const all = levels.flatMap(l => world.clubs[clubKey(teamId, l)])
  const pool = all.filter(id => id !== myId).map(id => world.players[id])
  const pit = pool.filter(p => p.position === 'P').sort((a, b) => pitcherValue(b) - pitcherValue(a))
  const hit = pool.filter(p => p.position !== 'P')
  const mineHere = all.includes(myId)
  const myIsP = mineHere && world.players[myId].position === 'P'
  const slotsP = (l: Level) => PITCHER_COUNT + EXTRA_SLOTS[l].pit - (mineHere && myIsP && l === world.me.level ? 1 : 0)
  // 필수 자리, 내야 1, 외야·지명타자 1, 나머지(null). 남는 자리는 구단이 가진 선수에 따라 팀마다 달라진다
  const myPos = mineHere ? world.players[myId].position : null
  const slotsH = (l: Level): (Position | Position[] | null)[] => {
    const list = [...CORE_SLOTS, INFIELD, OUTFIELD, ...Array<null>(HITTER_SLOTS.length + EXTRA_SLOTS[l].hit - CORE_SLOTS.length - 2).fill(null)]
    // 내 자리는 비운다. 포수면 포수 자리, 아니면 마지막 남는 자리
    if (mineHere && !myIsP && l === world.me.level) list.splice(myPos === 'C' ? list.indexOf('C') : list.length - 1, 1)
    return list
  }
  const need = levels.reduce((n, l) => n + slotsP(l), 0)
  if (pit.length !== need || hit.length !== levels.reduce((n, l) => n + slotsH(l).length, 0)) throw new Error(`구단 선수 구성이 맞지 않습니다: ${teamId}`)

  const next: Record<string, string[]> = {}
  for (const [i, l] of levels.entries()) {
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
      const best = from.reduce((a, b) => (hitterValue(b) > hitterValue(a) ? b : a))
      hit.splice(hit.indexOf(best), 1); ids.push(best.id)
    }
    if (mineHere && l === world.me.level) ids.push(myId)
    next[clubKey(teamId, l)] = ids
  }
  Object.assign(world.clubs, next)
  syncForty(world, teamId)
}

export function changeStyle(world: World, axis: 's1' | 's2' | 's3' | 's4' | 's5', value: string): { ok: boolean; reason?: string } {
  if (world.phase !== 'offseason' || world.offseasonWeek >= OFFSEASON.camp) return { ok: false, reason: '플레이스타일은 스프링캠프 시작 전까지만 바꿀 수 있습니다' }
  if (world.me.styleChanged[axis]) return { ok: false, reason: '이번 비시즌에 이미 이 축을 바꿨습니다' }
  if (axis === 's4') {
    if (!Object.prototype.hasOwnProperty.call(MENTAL_STYLES, value)) return { ok: false, reason: '올바른 스타일이 아닙니다' }
    if (world.me.careerStyle === value) return { ok: false, reason: '이미 그 스타일입니다' }
    world.me.careerStyle = value as CareerStyle
    world.me.styleChanged.s4 = true
    return { ok: true }
  }
  const p = me(world)
  const pitcher = p.position === 'P'
  const table = pitcher ? PITCHER_STYLES[axis] : BATTER_STYLES[axis]
  if (!Object.prototype.hasOwnProperty.call(table, value)) return { ok: false, reason: '올바른 스타일이 아닙니다' }
  const cur = pitcher ? p.pitchStyles![axis] : p.batStyles[axis] ?? 'balanced' // 비어 있는 것은 5축뿐
  if (cur === value) return { ok: false, reason: '이미 그 스타일입니다' }
  if (pitcher) p.pitchStyles = { ...p.pitchStyles!, [axis]: value } as PitcherStyles
  else p.batStyles = { ...p.batStyles, [axis]: value } as BatterStyles
  const s1 = pitcher ? PITCHER_STYLES.s1[p.pitchStyles!.s1].dist : BATTER_STYLES.s1[p.batStyles.s1].dist
  if (axis !== 's5') p.dist = jitterDist(worldRng(world), { ...BASE_DIST, ...s1 })
  world.me.styleChanged[axis] = true
  return { ok: true }
}

function startNextSeason(world: World): void {
  const rng = worldRng(world)
  world.year++; world.dayIndex = 0; world.phase = 'season'; world.offseasonWeek = 0
  world.scheduleSeed = Math.floor(rng.next() * 2 ** 32) >>> 0
  world.calendar = 2
  world.schedule = buildSchedule(createRng(world.scheduleSeed), 2, world.year)
  for (const k of Object.keys(world.standings)) world.standings[k] = { w: 0, l: 0, rs: 0, ra: 0 }
  // 지난 시즌 점수는 다음 시즌 평가에 30% 섞는다
  const scores: Record<string, number> = {}
  for (const id of Object.keys(world.stats)) { const v = world.players[id] && seasonScore(world, id); if (v) scores[id] = Math.round(v * 100) / 100 }
  world.prev = scores
  if (Object.keys(world.lg ?? {}).length) (world.lgPast ??= {})[world.year - 1] = world.lg!
  world.lg = {}
  world.lastStats = {} // 선수 정보 창에 보여 줄 지난 시즌 MLB·AAA 기록
  for (const t of TEAMS) for (const l of ['MLB', 'AAA'] as const) for (const id of world.clubs[clubKey(t.id, l)]) { const s = world.stats[id]; if (s?.g) world.lastStats[id] = s }
  world.stats = {}; world.makeups = {}; world.madeUp = {}; world.postseason = null; world.allStars = null
  delete world.half; delete world.minorPost
  const { s1, s2, s3, s5 } = world.me.styleChanged, changed = s1 || s2 || s3 || s5 // 4축은 타석 폼이 아니라 적응 기간이 없다
  for (const [id, st] of Object.entries(world.status)) {
    st.fatigue = 0; st.availableFromDay = -99; st.lastStartDay = -99 // 부상 일수는 그대로 이어진다
    delete st.qoFrom
    if (id === world.me.playerId && changed) st.adaptDays = 30
  }
  if (world.aflTired) { world.status[world.me.playerId].fatigue = AFL.fatigue; delete world.aflTired }
  if (world.intlTired) { world.status[world.me.playerId].fatigue = INTL.wbcFatigue; delete world.intlTired }
  world.me.styleChanged = { s1: false, s2: false, s3: false }
  world.me.coachBonus = null
  world.me.talks = []
  delete world.me.spring
  markPpi(world)
}

/** 부르는 팀이 없는 FA는 은퇴한다. */
export function retireUnsigned(world: World, note: (kind: CareerEvent['kind'], text: string) => void): void {
  world.me.retired = true; world.me.freeAgent = false; world.me.talks = []
  payOutstanding(world)
  note('retired', '계약해 주는 팀이 없어 은퇴합니다')
}

/** 다음 시즌 전까지 FA로 남았으면 최고 연봉 제안을 받아들이고, 부르는 팀이 없으면 은퇴한다. */
function settleFreeAgent(world: World, note: (kind: CareerEvent['kind'], text: string) => void, events: CareerEvent[]): void {
  if (!faOffers(world).length) openFreeAgency(world)
  const offers = faOffers(world)
  if (!offers.length) return retireUnsigned(world, note)
  signWith(world, offers.reduce((a, b) => (b.terms.salaryK > a.terms.salaryK ? b : a)).teamId)
  events.push({ kind: 'news', text: world.news[world.news.length - 1].text })
}

function noteRule5(world: World, note: (kind: CareerEvent['kind'], text: string) => void, events: CareerEvent[]): void {
  const mine = world.me.teamId
  for (const { id, from, to } of runRule5(world)) {
    const name = world.players[id].name
    if (id === world.me.playerId) note('trade', `룰5 지명: ${teamDisplayName(to, 'MLB')}로 옮깁니다`)
    else if (to === mine) { note('news', `룰5 지명 영입: ${name}`); tagTransfer(world, '룰5 지명'); notMine(events) }
    else if (from === mine) { note('news', `룰5 지명 이탈: ${name} (${teamDisplayName(to, 'MLB')})`); tagTransfer(world, '룰5 지명'); notMine(events) }
  }
}

/** 비시즌 한 주(0~19). 협상 마감·웨이버·시장은 매주, 정해진 일은 그 주에 돈다. */
export async function advanceWeek(world: World, decisions: Decisions): Promise<CareerEvent[]> {
  if (world.me.retired || world.phase !== 'offseason') return []
  if (world.intl || world.afl) return [] // 대회·AFL이 끝나기 전에는 주를 넘기지 않는다
  const events: CareerEvent[] = []
  const note = (kind: CareerEvent['kind'], text: string, from?: CareerEvent['from'], veto?: true) => { addNews(world, text, kind === 'trade' || kind === 'dfa' || veto ? 'transfer' : undefined, !veto && isTurning(kind), kind === 'trade' || kind === 'dfa' || veto ? { tag: kind === 'dfa' ? 'DFA' : '트레이드' } : undefined); events.push({ kind, text, from, ...(veto && { veto }) }) }
  // 시즌이 끝나면 첫 주 앞에 애리조나 가을 리그 명단이 나온다
  if (world.offseasonWeek === 0 && world.aflDone !== world.year) {
    const picks = selectAfl(world), mine = picks[world.me.teamId]
    postByClub(world, 'AFL 차출 명단', Object.entries(picks).flatMap(([teamId, ids]) => ids.map(id => ({ id, teamId, text: playerLabel(world, id) }))))
    if (!world.me.freeAgent && mine.includes(world.me.playerId)) { createAfl(world, picks); return [{ kind: 'news', text: 'AFL 명단에 뽑혔습니다' }] }
    world.aflDone = world.year
    events.push({ kind: 'news', text: 'AFL에 보낼 유망주를 발표했습니다', from: 'front', title: 'AFL 명단 발표', roster: rosterLines(world, mine) })
  }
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
      note('news', `구단이 ${TOURNAMENT_KO[due]} 대표팀 차출을 거부했습니다: ${why}`, 'front')
    }
    if (intlSideIds(world).includes(world.me.playerId)) return [...events, { kind: 'news', text: '대표팀에 발탁됐습니다' }]
    // 뽑히지 않았어도 명단은 보여 준다(대회를 끝내면 임시 선수가 지워지니 먼저 적는다)
    events.push({ kind: 'news', text: `${TOURNAMENT_KO[due]} 대표팀 명단이 발표됐습니다`, from: 'front', title: `${TOURNAMENT_KO[due]} 명단 발표`, roster: rosterLines(world, intlSideIds(world)) })
    events.push(...concludeIntl(world))
  }
  const week = world.offseasonWeek, last = OFFSEASON.weeks - 1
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
  if (week === OFFSEASON.rules) { const e = ruleOf(world.seed, world.year + 1).event; if (e) { const text = ruleNews(e, world.year + 1); addNews(world, text, 'office', false, { title: `${world.year + 1}시즌 경기 환경 지침 통보` }); events.push({ kind: 'news', text }) } } // 다음 시즌부터 적용된다
  if (week === OFFSEASON.camp) openCamp(world)
  if (week >= OFFSEASON.camp) { const line = springWeek(world); if (line) note('news', line) }
  /** 시장: 4주차부터 FA 영입, 윈터미팅부터 트레이드(윈터미팅 주만 여러 건) */
  const market = () => {
    if (week >= OFFSEASON.meetings) runTrades(world, week === OFFSEASON.meetings ? TRADES_PER_CHECK : 1)
    withdrawOffers(world, runFreeAgency(world).signed)
  }

  if (week === 0) {
    note('news', `${world.year}년 시상식이 끝났습니다`); notMine(events)
    if (!world.me.retired && promoteAgent(world)) note('news', `처음 뵙겠습니다, ${world.me.agent.name}입니다. 이제부터 제가 ${agentPerks(world).title} 에이전트로 계약을 맡겠습니다.`, 'agent')
  }
  else if (week === 1) {
    growWorld(world)
    if (forceRetire(me(world))) { world.me.retired = true; world.me.talks = []; world.me.choice = null; payOutstanding(world); note('retired', '더 이상 선수 생활을 이어가기 어렵습니다. 은퇴합니다') }
    const c = settleContracts(world)
    if (world.me.choice?.kind === 'option' || world.me.choice?.kind === 'optout') note('offer', world.me.choice.kind === 'option' ? '옵션을 행사할지 정해야 합니다. 다음 주까지 답하지 않으면 옵션 연봉이 시장 가치 이상일 때만 행사합니다'
      : '옵트아웃으로 FA가 될 수 있습니다. 다음 주까지 답하지 않으면 계약을 유지합니다')
    if (world.me.choice?.kind === 'qo') note('offer', '구단이 퀄리파잉 오퍼를 제시했습니다. 다음 주까지 답하지 않으면 거절합니다')
    if (world.me.talks.some(t => t.kind === 'arbitration' && t.state === 'open')) note('offer', '구단이 연봉 조정 금액을 제출했습니다')
    if (isFreeAgent(world)) { note('news', 'FA 자격을 얻었습니다'); tagTransfer(world, 'FA 자격'); world.news.at(-1)!.turning = true }
    if (!world.me.retired) { note('news', `계약 정산: 재계약 ${c.renewed.length}명, 연봉 조정 ${c.arbitrated.length}명, 논텐더 ${c.nonTendered.length}명, FA ${c.freeAgents.length}명`); tagTransfer(world, '계약 정산'); notMine(events) }
  } else if (week === 2) {
    releaseAged(world)
    for (const t of TEAMS) rebalanceOrg(world, t.id)
    const p = me(world)
    if (isFreeAgent(world)) {
      const n = openFreeAgency(world).length
      if (n) note('offer', `${n}개 구단이 FA 계약을 제안했습니다`)
    } else if (!world.status[p.id].il) {
      const r = await decisions.front({ player: p, level: world.me.level, perfBonus: moveBonus(world), age: p.age, canTrade: canTradeMe(world), day: world.year })
      applyFront(world, r.move, r.line, note)
    }
  } else if (week === OFFSEASON.meetings) {
    protectProspects(world)
    const { moved } = runMinorFa(world)
    note('news', `마이너 FA: ${moved}명이 팀을 옮겼습니다`); tagTransfer(world, '마이너 FA'); notMine(events)
    if (!world.me.freeAgent && !world.me.retired && !world.me.choice && minorFaEligible(world, world.me.playerId)) {
      world.me.choice = { kind: 'minorFA' }
      note('consent', '마이너 FA 자격이 생겼습니다. 답하지 않으면 팀에 남습니다')
    }
    noteRule5(world, note, events) // 3주차 조직 재편 뒤라야 룰5 선수가 MLB에 남는다
    market()
  } else if (week === OFFSEASON.winter) {
    const p = me(world)
    const candidates = p.position === 'P' || world.me.pendingOffer ? [] : positionCandidates(world, p.id)
    if (candidates.length) {
      const r = await decisions.positionAdvice({ player: p, candidates })
      if (r.pick) { world.me.pendingOffer = r.pick; remember(world, 'manager', '포지션 변경·확대를 권함'); note('positionOffer', r.line || '감독이 포지션 변경을 권합니다') }
    }
    market()
    const signed = runIntlSigning(world).filter(x => x.teamId === world.me.teamId).length
    note('news', `국제 계약: ${teamDisplayName(world.me.teamId, 'MLB')}가 신인 ${signed}명과 계약했습니다`); tagTransfer(world, '국제 계약'); notMine(events) // 구단 이름은 모두 모음으로 끝난다
    if (offerExtension(world)) note('offer', '구단이 연장 계약을 제안했습니다')
    if (isFreeAgent(world)) {
      openFreeAgency(world, last)
      const n = faOffers(world).length // 이미 열린 제안은 openFreeAgency가 돌려주지 않는다
      note('offer', n ? `아직 계약하지 않았습니다. ${n}개 구단이 마지막 FA 제안을 보냈습니다. 개막까지 서명하지 않으면 연봉이 가장 높은 제안과 계약합니다`
        : '지금 관심을 보이는 구단이 없습니다. 이대로 계약하지 못하면 선수 생활이 끝날 수 있습니다')
    }
  } else if (week === last) {
    // 내 FA를 먼저 정한다. AI의 마지막 라운드가 자리와 예산을 채우면 부르는 팀이 없어진다
    if (isFreeAgent(world)) settleFreeAgent(world, note, events)
    withdrawOffers(world, runFreeAgency(world, { final: true }).signed)
    if (world.me.retired) return events
    if (openingRoster(world)) { moveMe(world, 'MLB'); noteFront(world, 'promote'); note('promotion', '스프링캠프 성적으로 개막 로스터에 들었습니다', 'front') }
    startNextSeason(world)
    note('phase', `${world.year}년 시즌이 시작됩니다`)
    offerMinorOptout(world, note)
    return events
  } else if (week > 2) market()
  if (week === OFFSEASON.camp - 1) note('news', '다음 주에 스프링캠프가 시작됩니다. 플레이스타일을 바꿀 수 있는 마지막 주입니다')
  world.offseasonWeek++
  announceAwards(world, world.offseasonWeek)
  return events
}
