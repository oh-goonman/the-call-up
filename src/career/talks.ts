import { gradeName } from '../sim/grade'
import { rate3 } from '../util'
import { check, withChecks } from './checks'
import { npcOf } from '../npc/state'
import { autoAnswer, chatGone, isCool, queueChat, TOPICS, type Chat, type TopicId } from './chat'
import { RATING_KO } from './decisions'
import type { DayReport } from './day'
import type { CareerEvent } from './events'
import { absDay, baselineAvg, benchStreak, clubLog, fireP, hitWindow, inningsText, persona, roll, startedRecently, startsWindow, stintLog } from './form'
import { usageReason } from './manager-reason'
import { managerOf } from './staff'
import { batRole, heldSlot } from './batting-order'
import { batMove } from './bat-role'
import { orderRole } from './job'
import { PEN_NAME, PEN_RANK, roTo } from './pen'
import { mgrPerf } from './perf'
import { POSITION_KO, TALK } from './rules'
import { ratingOf, weakestRatings } from './training'
import { rotationOf, usageOn, sitsToday } from './lineup'
import type { TeamGameSide } from '../sim/game'
import { clubKey, type GameEntry, type PenRole, type PenWhy, type Rating, type World } from './world'
import { ELIGIBLE_SKILL, type FieldPosition, type Player } from '../sim/types'

/** p는 정해진 확률, 없으면 넘은 정도(sev)로 구한다 */
export type Pending = { topic: TopicId; facts: string; ctx?: Chat['ctx'] } & ({ sev: number } | { p: number })

const ROLE = { SP: '선발', RP: '불펜' }

/** 오늘 경기에서 선발에서 빠졌거나 타순·보직이 바뀌었는지. 내가 고른 조정과 거기서 돌아온 것은 말하지 않는다 */
/** pre: 경기 전 아침에 라인업으로 짐작한 기록이라 아직 기록(log)에 들어 있지 않다 */
function usageTalk(world: World, today: GameEntry[], day: number, pre = false): Pending | null {
  const sev = TALK.fire.usageSev
  const before = stintLog(world).filter(e => e.d !== day)
  const moved = today.some(e => e.moved)
  if (world.players[world.me.playerId].position === 'P') {
    const last = before.filter(e => e.role).at(-1)
    const oldRole = last?.role, newRole = today.flatMap(e => e.role ?? []).at(-1)
    if (moved || last?.moved || !oldRole || !newRole || oldRole === newRole) return null
    return { topic: 'usage.slot', facts: withChecks(`보직이 ${ROLE[oldRole]}에서 ${ROLE[newRole]}으로 바뀌었습니다.`, usageReason(world, today.at(-1)!, newRole === 'RP' ? 'down' : 'up')), ctx: { oldRole, newRole }, sev }
  }
  if (!today.some(e => e.started)) {
    if (today.some(e => e.sat)) return null
    const { of, starts, streak } = TALK.benched
    const recent = startedRecently(world, of, day), run = benchStreak(world) + (pre ? today.length : 0)
    const facts = recent >= starts ? `최근 ${of}경기 중 ${recent}경기 선발이었는데 오늘은 선발에서 빠졌습니다.`
      : run >= streak && run - today.length < streak ? `${run}경기 연속 선발에서 빠졌습니다.` : null
    return facts ? { topic: 'usage.bench', facts: withChecks(facts, usageReason(world, today.at(-1)!, 'down')), sev } : null
  }
  return null // 타자의 타순·보직 변경은 batTalk가 알린다
}

/** 부상·IL이 아니고 오늘 경기 기록이 있다 */
const playedToday = (world: World, day: number): boolean => {
  const st = world.status[world.me.playerId]
  return !st.injury && !st.il && stintLog(world).some(e => e.d === day)
}

/** 감독의 성적 대화 조건. 장기 조건이 맞으면 단기는 보지 않는다 */
export function formTalk(world: World, longOnly = false, log = clubLog(world)): Pending | null {
  const trait = persona(world, 'manager')
  const wait = (trait.patience - 0.5) * TALK.wait.patience + (npcOf(world, 'manager').trust - 50) / 50 * TALK.wait.trust

  if (world.players[world.me.playerId].position === 'P') {
    const long = (): Pending | null => {
      const w = startsWindow(world, TALK.longPitch.starts, log)
      if (w.outs < TALK.longPitch.outs) return null
      const era = w.er * 27 / w.outs, slump = TALK.longPitch.slumpEra + wait * TALK.wait.era
      const line = era >= slump ? slump : era <= TALK.longPitch.hotEra ? TALK.longPitch.hotEra : null
      if (line === null) return null
      return { topic: line === slump ? 'form.longCold' : 'form.longHot', facts: `최근 선발 ${w.n}경기 평균자책 ${era.toFixed(2)}`, sev: Math.abs(era - line) / TALK.fire.eraDiff }
    }
    const short = (): Pending | null => {
      const { starts, slumpOuts, slumpR, hotOuts, hotR } = TALK.shortPitch
      const w = startsWindow(world, starts, log)
      if (w.n < starts) return null
      const cold = w.recent.every(p => p.outs <= slumpOuts && p.r >= slumpR)
      if (!cold && !w.recent.every(p => p.outs >= hotOuts && p.r <= hotR)) return null
      return { topic: cold ? 'form.shortCold' : 'form.shortHot', facts: `최근 선발 ${starts}경기 ${inningsText(w.outs)} ${w.r}실점`, sev: TALK.fire.shortPitchSev }
    }
    return long() ?? (longOnly ? null : short())
  }

  const adj = Math.max(-TALK.baseline.cap, Math.min(TALK.baseline.cap, (baselineAvg(world) - TALK.baseline.avg) * TALK.baseline.scale))
  const hit = (rule: typeof TALK.shortHit, cold: TopicId, hot: TopicId): Pending | null => {
    const w = hitWindow(world, rule.games, log)
    if (w.ab < rule.ab) return null
    const avg = w.h / w.ab, slump = rule.slump + adj - wait, high = rule.hot + adj
    const line = avg < slump ? slump : avg >= high ? high : null
    if (line === null) return null
    return { topic: line === slump ? cold : hot, facts: `최근 ${w.n}경기 타율 ${rate3(avg)}(${w.ab}타수 ${w.h}안타)`, sev: Math.abs(avg - line) / TALK.fire.avgDiff }
  }
  return hit(TALK.longHit, 'form.longCold', 'form.longHot') ?? (longOnly ? null : hit(TALK.shortHit, 'form.shortCold', 'form.shortHot'))
}

/** 감독이 불펜 보직을 알린다. 주간 배정이 마지막으로 알린 보직과 달라졌을 때만(첫 배정 포함) 한 번 */
export function penTalk(world: World): Pending | null {
  const me = world.me, key = clubKey(me.teamId, me.level), role = world.pen?.[key]?.roles[me.playerId]
  // 임시 선발로 하루 사람이 오간 클럽의 보직은 돌아온 뒤에 본다
  if (!role || world.phase !== 'season' || world.spot?.some(s => s.team === me.teamId && (s.to === me.level || s.from === me.level))) return null
  const was = me.penTold?.club === key ? me.penTold.role : undefined
  if (role === was) return null
  me.penTold = { club: key, role }
  // 근거는 보직을 정할 때 남긴 까닭을 그대로 쓴다
  const reason = world.pen?.[key]?.why?.[me.playerId], goal = world.pen?.[key]?.ramp?.[me.playerId]?.goal
  const up = was ? PEN_RANK[role] <= PEN_RANK[was] : PEN_RANK[role] <= PEN_RANK.middle
  const why = penWhy(world, reason, goal, was !== undefined, up)
  const rehab: Record<string, string> = reason?.startsWith('rehab') ? { key: `pen.rehab.${reason.slice(5).toLowerCase()}` } : {}
  if (!was) return { topic: 'usage.pen', facts: withChecks(`${PEN_NAME[role]} 보직을 맡게 됐습니다.`, why), ctx: { newRole: role, move: 'new', ...rehab }, p: 1 }
  const move = PEN_RANK[role] < PEN_RANK[was] ? 'up' : PEN_RANK[role] > PEN_RANK[was] ? 'down' : 'side'
  return { topic: 'usage.pen', facts: withChecks(`보직이 ${PEN_NAME[was]}에서 ${roTo(role)} 바뀌었습니다.`, why), ctx: { oldRole: was, newRole: role, move, ...rehab }, p: 1 }
}

/** 보직 통보의 근거. 올라간 통보에는 ✓, 내려간 통보에는 ✕가 있고, 부상 복귀 첫 통보만 설명(·)이다 */
function penWhy(world: World, reason: PenWhy | undefined, goal: PenRole | undefined, changed: boolean, up: boolean): string {
  const path = goal ? check('·', `경기력 회복 추이에 따라 원래 보직(${PEN_NAME[goal]})까지 단계적으로 올라감`) : ''
  switch (reason) {
    case 'won': return withChecks(check('✓', '올 시즌 성적이 좋음'), check('✓', '맡던 투수가 부진함'))
    case 'lost': return withChecks(check('✕', '올 시즌 성적이 부진함'), check('✕', '올라온 투수의 성적이 좋음'))
    case 'returned': return check('✕', '부상에서 돌아온 투수가 원래 자리를 되찾음')
    case 'rehabStart': return withChecks(check('·', '부상 복귀 뒤라 낮은 보직부터 시작'), path)
    case 'rehabUp': return withChecks(check('✓', '복귀 등판을 잘 마침'), path)
    case 'rehabDone': return check('✓', '복귀 등판을 마치고 원래 보직 회복')
    case 'rehabDown': return withChecks(check('✕', '복귀 등판 결과가 좋지 않음'), path)
  }
  if (changed) return up ? check('✓', '불펜 구성이 바뀌어 더 중요한 자리를 채움') : check('✕', '불펜 구성이 바뀌며 자리가 조정됨')
  // 처음 받는 보직
  const perf = mgrPerf(world, world.me.playerId)
  return perf >= 1 ? check('✓', '성적이 좋음') : perf <= -1 ? check('✕', '성적이 부진') : up ? check('✓', '불펜 내 평가에서 앞섬') : check('✕', '불펜 내 평가에서 밀림')
}

/**
 * 감독이 타자 보직을 알린다. 마지막으로 알린 보직과 달라졌을 때만 한 번. 지금 팀에서 처음 받는 보직은 화면에만 보인다.
 * ctx의 타순은 '전 자리가 낫다'는 답(move)과 대사(key)에 쓴다
 */
export function batTalk(world: World): Pending | null {
  const me = world.me, key = clubKey(me.teamId, me.level)
  if (world.phase !== 'season' || world.players[me.playerId].position === 'P') return null
  if (me.chats?.some(c => c.topic === 'usage.slot')) return null // 답하지 않은 통보가 있으면 다음에 알린다
  const slot = heldSlot(world.order?.[key], me.playerId) + 1
  if (!slot) return null
  const was = me.batTold?.club === key ? me.batTold.slot : undefined
  if (was && batRole(was - 1) === batRole(slot - 1)) return null
  me.batTold = { club: key, slot }
  if (was === undefined) return null
  // 면담에서 벤치라고 들은 뒤 처음 받는 보직
  if (!was) return { topic: 'usage.slot', facts: `타자 보직을 ${orderRole(slot)}${slot >= 6 ? '으로' : '로'} 맡게 됐습니다.`, ctx: { newSlot: slot, key: 'slot.join' }, p: 1 }
  const { line, down } = batMove(batRole(was - 1), batRole(slot - 1), managerOf(world, me.teamId).style.order)
  const why = usageReason(world, {} as GameEntry, down ? 'down' : 'up', true)
  return { topic: 'usage.slot', facts: withChecks(`타자 보직이 ${orderRole(was)}에서 ${orderRole(slot)}${slot >= 6 ? '으로' : '로'} 바뀌었습니다.`, why), ctx: { oldSlot: was, newSlot: slot, key: line }, p: 1 }
}

/** 경기 전 아침: 감독이 짠 라인업으로 오늘 내 기용(선발 제외·타순 변경·선발 등판)을 짐작해 면담을 만든다. 경기 뒤 판정과 같은 규칙이다 */
export function morningUsageTalk(world: World, side: TeamGameSide, day: number): Pending | null {
  const me = world.me, st = world.status[me.playerId], log = stintLog(world)
  if (st.injury || st.il || log.length < TALK.minLog) return null
  const isP = world.players[me.playerId].position === 'P'
  const slot = side.lineup.findIndex(s => s.player.id === me.playerId)
  const started = isP ? side.startingPitcher.id === me.playerId : slot >= 0
  const use = usageOn(world, world.clubs[clubKey(me.teamId, me.level)], me.teamId, day)
  const sat = use.sit || sitsToday(world, me.teamId, day), moved = isP ? use.pen || use.start : use.delta !== 0 || use.to !== undefined
  const entry: GameEntry = { y: world.year, d: day, club: clubKey(me.teamId, me.level), played: started, started, slot: started && !isP ? slot + 1 : null,
    role: isP && started ? 'SP' : null, bat: null, pitch: null, ...(sat && { sat: true }), ...(moved && { moved: true }) }
  const p = usageTalk(world, [entry], day, true)
  return p && !isCool(world, p.topic, day) ? p : null
}

/** 판정만 한다. 상태를 바꾸지 않는다 */
export function managerTalks(world: World, report: DayReport): Pending[] {
  const st = world.status[world.me.playerId]
  const log = stintLog(world), today = log.filter(e => e.d === report.dayIndex)
  if (st.injury || st.il || log.length < TALK.minLog || !today.length) return []
  return [usageTalk(world, today, report.dayIndex), formTalk(world)]
    .flatMap(p => (p && !isCool(world, p.topic, world.dayIndex) ? [p] : []))
}

/** 코치·기자는 지금 클럽에 이어서 뛴 기록만 말한다. 감독 대화와 같이 minLog경기부터 */
function stintSlump(world: World): Pending | null {
  const log = stintLog(world)
  if (log.length < TALK.minLog) return null
  const p = formTalk(world, true, log)
  return p?.topic === 'form.longCold' ? p : null
}

/** 장기 부진인지. 대화 쿨다운과는 상관없다 */
export const longSlump = (world: World): boolean => stintSlump(world) !== null

/** 훈련 방향을 마지막으로 연 뒤 다음까지의 간격(일). 연 날마다 정해진다 */
const directionGap = (world: World, day: number) => TALK.direction.gap + Math.floor(roll(world, 'dirgap', day) * TALK.direction.spread)

/** 훈련 방향에서 팀에 필요한 것을 찾을 때 견주는 무리: 야수는 같은 포지션, 투수는 선발진이거나 그 밖의 투수. 나와 다친 선수는 뺀다 */
function peersOf(world: World, ids: string[], starter: boolean): Player[] {
  const me = world.players[world.me.playerId]
  const rotation = me.position === 'P' ? rotationOf(world, ids) : []
  const group = me.position !== 'P' ? ids.map(id => world.players[id]).filter(q => q.position === me.position)
    : starter ? rotation : ids.map(id => world.players[id]).filter(q => q.position === 'P' && !rotation.includes(q))
  return group.filter(q => q.id !== me.id && world.status[q.id].il === null && !world.status[q.id].injury)
}

/** 내 팀의 동료들이 같은 레벨 평균에 비해 가장 처지는 능력치. 견줄 동료가 없으면 null */
export function teamNeed(world: World): { rating: Rating; facts: string } | null {
  const me = world.players[world.me.playerId], mine = world.clubs[clubKey(world.me.teamId, world.me.level)]
  const isP = me.position === 'P', starter = isP && rotationOf(world, mine).includes(me)
  const mates = peersOf(world, mine, starter)
  if (!mates.length) return null
  const league = Object.entries(world.clubs).filter(([k]) => k.endsWith(`:${world.me.level}`)).flatMap(([, ids]) => peersOf(world, ids, starter))
  // 골라도 쓸 데가 없는 것: 지명타자의 수비와 어깨, 불펜의 체력
  const skip: Rating[] = me.position === 'DH' ? ['fielding', 'arm'] : isP && !starter ? ['stamina'] : []
  const mean = (group: Player[], k: Rating) => group.reduce((a, q) => a + ratingOf(q, k), 0) / group.length
  const [rating, gap] = weakestRatings(me).filter(k => !skip.includes(k))
    .map(k => [k, mean(mates, k) - mean(league, k)] as const).reduce((a, b) => (b[1] < a[1] ? b : a))
  const who = isP ? (starter ? '선발진' : '불펜') : `${POSITION_KO[me.position as Exclude<typeof me.position, 'P'>]} 동료`
  return { rating, facts: gap < 0 ? `우리 팀 ${who}${isP ? '은' : '는'} ${RATING_KO[rating]} 쪽이 아쉽습니다.` : `우리 팀 ${who} 가운데서는 ${RATING_KO[rating]} 쪽이 그나마 여유가 적습니다.` }
}

function directionTalk(world: World): Pending | null {
  const last = world.me.cool?.['coach.direction']
  if (last !== undefined && absDay(world) - last < directionGap(world, last % 1000)) return null
  const me = world.players[world.me.playerId], order = weakestRatings(me), weak = order[0], strong = order.at(-1)!
  const need = ratingOf(me, strong) - ratingOf(me, weak) <= TALK.direction.even ? teamNeed(world) : null
  const facts = `가장 약한 능력은 ${RATING_KO[weak]}, 가장 강한 능력은 ${RATING_KO[strong]}입니다.`
  // 팀에 필요한 것이 약점·강점과 같으면 선택지가 늘지 않으니 있는 선택지를 가리켜 권한다
  const advice = need?.rating === weak ? '팀에도 필요한 부분이니 약점을 채우는 쪽을 권합니다.'
    : need?.rating === strong ? '팀에도 필요한 부분이니 강점을 살리는 쪽을 권합니다.' : '팀에 필요한 부분을 채우는 쪽을 권합니다.'
  return { topic: 'coach.direction', facts: need ? `${facts} 능력이 고른 편입니다. ${need.facts} ${advice}` : facts,
    ctx: { weak, strong, ...(need && { team: need.rating }), days: directionGap(world, world.dayIndex) }, p: TALK.direction.p }
}

export function techTalk(world: World): Pending | null {
  const log = stintLog(world)
  if (log.length < TALK.minLog) return null
  const found = (rating: Rating, facts: string, sev: number): Pending => ({ topic: 'coach.tech', facts, ctx: { rating }, sev })
  if (world.players[world.me.playerId].position === 'P') {
    const { starts, outs, bb9, hr9 } = TALK.pitchTech
    const w = startsWindow(world, starts, log)
    if (w.outs < outs) return null
    const bb = w.bb * 27 / w.outs, hr = w.hr * 27 / w.outs, head = `최근 선발 ${w.n}경기 ${inningsText(w.outs)}`
    if (bb >= bb9) return found('control', `${head} 볼넷 ${w.bb}개`, (bb - bb9) / bb9)
    return hr >= hr9 ? found('movement', `${head} 피홈런 ${w.hr}개`, (hr - hr9) / hr9) : null
  }
  const { games, pa, kRate } = TALK.contact
  const c = hitWindow(world, games, log)
  if (c.pa >= pa && c.k / c.pa >= kRate) return found('contact', `최근 ${c.n}경기 ${c.pa}타석 삼진 ${c.k}개(삼진% ${Math.round(c.k / c.pa * 100)})`, (c.k / c.pa - kRate) / kRate)
  const w = hitWindow(world, TALK.power.games, log)
  return w.ab >= TALK.power.ab && w.xbh === 0 ? found('power', `최근 ${w.n}경기 ${w.ab}타수 장타 없음`, (w.ab - TALK.power.ab) / TALK.power.ab) : null
}

/** 처음 본 연습 포지션은 posMark만 채운다 */
function positionTalk(world: World): Pending | null {
  const { posSkill } = world.players[world.me.playerId]
  if (!posSkill) return null // 투수
  const practice = world.status[world.me.playerId].practice
  for (const pos of practice) if (world.me.posMark?.[pos] === undefined) world.me.posMark = { ...world.me.posMark, [pos]: posSkill[pos] }
  if (isCool(world, 'coach.position', world.dayIndex)) return null
  for (const [pos, mark] of Object.entries(world.me.posMark ?? {}) as [FieldPosition, number][]) {
    const skill = posSkill[pos]
    // 끝난 뒤 대답하면 mark도 70 이상이 되어 다시 걸리지 않는다
    const moved = practice.includes(pos) ? skill - mark >= TALK.positionGain : skill >= ELIGIBLE_SKILL && mark < ELIGIBLE_SKILL
    const from = gradeName(mark), to = gradeName(skill) // 화면에는 등급으로
    if (moved) return { topic: 'coach.position', facts: from === to ? `${POSITION_KO[pos]} 숙련도가 ${to} 등급 안에서 올랐습니다.` : `${POSITION_KO[pos]} 숙련도가 ${from}에서 ${to}으로 올랐습니다.`, ctx: { pos },
      sev: (skill - mark - TALK.positionGain) / TALK.positionGain }
  }
  return null
}

/** posMark를 채우는 것 말고는 상태를 바꾸지 않는다 */
export function coachTalks(world: World, report: DayReport): Pending[] {
  if (!playedToday(world, report.dayIndex)) return []
  const tech = isCool(world, 'coach.tech', world.dayIndex) ? null : techTalk(world)
  return [directionTalk(world), tech, positionTalk(world)].flatMap(p => p ?? [])
}

export function mediaTalks(world: World, report: DayReport, tone: 'great' | 'bad' | null, longCold: boolean): Pending[] {
  const found: Pending[] = []
  if (tone && !isCool(world, 'media.interview', world.dayIndex))
    found.push({ topic: 'media.interview', facts: tone === 'great' ? '오늘 경기에서 크게 활약했습니다.' : '오늘 경기에서 크게 부진했습니다.', ctx: { good: tone === 'great' ? 1 : 0 }, p: TALK.interviewP[tone] })
  if (longCold && playedToday(world, report.dayIndex) && !isCool(world, 'media.controversy', world.dayIndex))
    found.push({ topic: 'media.controversy', facts: stintSlump(world)?.facts ?? '부진이 길어지고 있습니다.', p: TALK.scandalP })
  return found
}

/** 가벼운 대화를 남기는 순서: 성적, 코칭, 몸 관리, 평가, 이적, 논란. 나머지(인터뷰)는 맨 뒤 */
const RANK = ['slump.', 'form.', 'coach.', 'medical.', 'front.review', 'front.trade', 'media.controversy']
const rank = (t: TopicId) => { const i = RANK.findIndex(prefix => t.startsWith(prefix)); return i < 0 ? RANK.length : i }

/** day는 방금 치른 경기의 dayIndex. 빠르게 넘기기면 가벼운 대화는 바로 자동 대답한다 */
export function openTalks(world: World, found: Pending[], o: { fast: boolean; day: number }): CareerEvent[] {
  if (world.me.chats) world.me.chats = world.me.chats.filter(c => !chatGone(world, c))
  const fresh = found.filter(p => !(o.fast && TOPICS[p.topic].skipFast) && !world.me.chats?.some(c => c.topic === p.topic))
  const passed = fresh.filter(p => roll(world, p.topic, o.day) < ('p' in p ? p.p : fireP(p.sev))) // 떨어진 것은 두 개 자리를 차지하지 않는다
  const light = passed.filter(p => TOPICS[p.topic].light).sort((a, b) => rank(a.topic) - rank(b.topic)).slice(0, TALK.lightPerDay)
  const events: CareerEvent[] = []
  for (const p of [...passed.filter(p => !TOPICS[p.topic].light), ...light]) {
    const chat = queueChat(world, p.topic, p.facts, p.ctx)
    const isLight = TOPICS[p.topic].light
    if (o.fast && isLight) autoAnswer(world, chat)
    else events.push({ kind: isLight ? 'chat' : TOPICS[p.topic].stop ?? 'usage', text: p.facts, from: chat.role, chat: chat.id })
  }
  return events
}
