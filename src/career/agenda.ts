import { LEAGUES, leagueKey } from './fall-leagues'
import { termsItems } from './winter'
import { eventNotice } from './event-staff'
import { intlHosts } from './intl/tournament'
import { HOST_KO } from '../data/event-parks'
import { rehabPlan } from './rehab-program'
import { check, withChecks } from './checks'
import { campReason } from './notice-reason'
import { eventWeek } from './world'
import { teamDisplayName } from '../data/teams'
import { welcomeOf } from './debut'
import { ceremonyCards } from './awards'
import type { NpcRole } from '../npc/state'
import { answerChat, chatGone, isCool, queueChat, TOPICS, type Chat, type TopicId } from './chat'
import { ensurePen, patchPen } from './pen'
import { bodyTalks } from './medical'
import { morningUsageTalk, openTalks, penTalk, batTalk, type Pending } from './talks'
import { patchOrder } from './batting-order'
import { askLineup, bodyCheck, dayBrief, fastForward, stepDay, type FastMode } from './career'
import { noteInto } from './news'
import { respondChoice } from './choices'
import type { DayReport } from './day'
import type { Decisions } from './decisions'
import { stopEvent, type CareerEvent } from './events'
import { snapshotSide, type ManagerCall, type SideSnapshot } from './lineup'
import { stepIntlDay } from './intl/day'
import { concludeEvent, eventDay, eventGame, eventOver, eventSide, inEvent, invitePending } from './event-day'
import { earlyCampKind, earlyCampWeek, type EarlyCampKind } from './early-camp'
import { rosterLines, type RosterLine } from './roster-lines'
import { TOURNAMENT_KO } from './intl/offseason'
import { faOffers, isFreeAgent, mustDecide } from './my-contract'
import { advanceWeek, respondConsent, respondPosition } from './offseason'
import { pitchOfferLine, respondPitch } from './pitch-offer'
import { OFFSEASON, POSITION_KO, EARLY_CAMP } from './rules'
import { campDays, campGameNo, campOf, campRoster, playCampDay, record } from './spring'
import { fixNumbers, keepMyNumber, setMyNumber } from './numbers'
import { respondTrade } from './trade'
import { applyAction, validateAction } from './training'
import type { Choice, MyAction, NewsGroup, NewsItem, Talk, World } from './world'
import { positionReason } from './positions'

type AgendaKind = 'meeting' | 'training' | 'game' | 'notice' | 'position' | 'pitchOffer' | 'consent' | 'trade' | 'choice' | 'talk' | 'chat' | 'week' | 'announce' | 'offmeet' | 'award' | 'camp' | 'number' | 'earlycamp'
export type AgendaItem = { id: string; kind: AgendaKind; from?: NpcRole; title: string; text: string; done: boolean; ref?: string; roster?: RosterLine[]; groups?: NewsGroup[]
  answered?: { picked: string; chat?: Chat; options?: { id: string; label: string }[] } } // 처리할 때 본 대화와 고른 답(완료 항목을 그때 화면대로 다시 보여 준다)
export type Agenda = {
  year: number; dayIndex: number; stage: 'morning' | 'between' | 'evening'; planned: boolean; items: AgendaItem[]
  trained?: true // action의 훈련을 고를 때 이미 적용했다(피로가 바로 보이게). 하루를 진행할 때 다시 적용하지 않는다
  told?: CareerEvent[] // 훈련을 미리 적용하면서 나온 통보. 하루를 마칠 때 저녁 일정에 넣는다
  action: MyAction | null; call: ManagerCall | null; side: SideSnapshot | null; side2?: SideSnapshot; report: DayReport | null
  intl?: number // 대표팀 대회·AFL 일정이면 며칠째(0부터)
  week?: number // 비시즌 일정이면 몇 주째(0부터)
}

const TITLE: Record<AgendaKind, string> = {
  meeting: '팀 미팅', training: '훈련', game: '경기', notice: '', position: '기용', pitchOffer: '구종', consent: '통보', trade: '이적', choice: '계약', talk: '계약', chat: '대화', week: '비시즌', announce: '명단 발표',
    offmeet: '비시즌 면담', award: '시상식', camp: '경기 결과', number: '등번호', earlycamp: '조기 캠프',
}
const WEEK_TEXT: Record<number, string> = {
  0: '비시즌이 시작됐습니다', 1: '선수들이 한 살을 먹고 계약을 정산합니다', 2: '구단이 선수단을 다시 짭니다',
  [OFFSEASON.meetings]: '윈터미팅이 열립니다. 룰5 지명과 마이너 FA가 있습니다', [OFFSEASON.winter]: '국제 계약과 연장 계약, 포지션 논의를 합니다',
  [OFFSEASON.weeks - 1]: 'FA를 마무리하고 다음 시즌을 시작합니다',
}

/** 비시즌 주(0부터)의 날짜. 첫 주가 11월 7일이다 */
export function weekDate(week: number): string {
  const d = new Date(Date.UTC(2000, 10, 7 + 7 * week))
  return `${d.getUTCMonth() + 1}월 ${Math.ceil(d.getUTCDate() / 7)}주`
}

function weekText(world: World): string {
  const week = world.offseasonWeek
  if (week === OFFSEASON.camp - 1 && campDays(world)) return `스프링캠프를 앞두고 ${campOf(world) === 'MLB' ? '메이저' : campOf(world)} 캠프 선수끼리 청백전을 치릅니다`
  if (week < OFFSEASON.camp) return WEEK_TEXT[week] ?? '개인 훈련을 하는 주입니다'
  const early = earlyCampWeek(world)
  if (early) return `조기 집중 캠프 ${early}/${EARLY_CAMP.weeks}주차를 보냅니다`
  const camp = campOf(world)
  const name = camp === 'MLB' ? '메이저' : camp
  const text = !camp ? '스프링캠프 기간이지만 시범경기에 나가지 않습니다' : `${name} 캠프에서 시범경기를 치릅니다`
  return (week === OFFSEASON.weeks - 1 ? `${WEEK_TEXT[week]}. ` : '') + text + springLine(world)
}

/** 주간 카드에 붙는 시범경기 누적. 경기를 치를 때마다 카드의 이 줄을 새로 쓴다 */
function springLine(world: World): string {
  const s = world.me.spring
  return !s ? '' : `\n지금까지 ${s.g}경기 ${record(world.players[world.me.playerId].position === 'P', s)}`
}

/** 비시즌에 매주 하는 훈련. 고르지 않았으면 타자는 타격, 투수는 투구 */
export const offTraining = (world: World): MyAction => world.me.offTraining ?? { kind: world.players[world.me.playerId].position === 'P' ? 'pitching' : 'batting' }

/** 한 주치 훈련. 피로는 시즌을 열 때 지우므로 쌓지 않는다 */
function trainWeek(world: World): void {
  if (eventWeek(world)) return // 대표팀·AFL에서 한 훈련이 이번 주 훈련이다
  const action = offTraining(world), st = world.status[world.me.playerId]
  if (validateAction(world, action)) return
  const fatigue = st.fatigue
  const early = earlyCampWeek(world)
  const days = OFFSEASON.trainDays * (early ? EARLY_CAMP.train[world.me.earlyCamp!.kind] : 1)
  for (let i = 0; i < days; i++) applyAction(world, action)
  st.fatigue = fatigue
}

/** 답할 것이 없는 주를 이어서 넘긴다. 답할 일·대회·FA 제안이 생기거나 스프링캠프가 시작되면 멈춘다 */
export async function skipWeeks(world: World, decisions: Decisions): Promise<CareerEvent[]> {
  const events: CareerEvent[] = []
  for (;;) {
    events.push(...await runDay(world, decisions))
    if (world.agenda || world.intl || world.afl || world.phase !== 'offseason' || world.me.retired || events.some(e => e.kind === 'offer')) return events
    await openDay(world, decisions)
    if (world.offseasonWeek >= OFFSEASON.camp - 1 || world.agenda!.items.length > 1 || !canPlay(world)) return events
  }
}
const ROLE_TITLE: Record<NpcRole, string> = { manager: '기용', coach: '코칭', medical: '부상', media: '기사', front: '통보', agent: '계약', analyst: '분석' }
const CHOICE_TEXT: Record<Choice['kind'], string> = {
  option: '계약 옵션을 행사할지 정해야 합니다', optout: '옵트아웃할지 정해야 합니다',
  outright: '아웃라이트를 거부하고 FA가 될 수 있습니다', minorOptout: '마이너 계약을 옵트아웃하고 FA가 될 수 있습니다',
  minorFA: '마이너 FA를 선언할 수 있습니다', qo: '퀄리파잉 오퍼를 수락할지 정해야 합니다',
}

type Extra = { from?: NpcRole; ref?: string; title?: string; roster?: RosterLine[]; groups?: NewsGroup[] }
function add(items: AgendaItem[], kind: AgendaKind, text: string, o: Extra = {}): void {
  items.push({ id: `${kind}:${items.length}`, kind, title: TITLE[kind], text, done: false, ...o })
}

/** 등번호를 고를 차례면 일정에 올린다. 첫 입단은 착용식이다 */
function addNumber(world: World, items: AgendaItem[]): void {
  const ask = world.me.numberAsk
  if (!ask || items.some(i => i.kind === 'number')) return
  const club = teamDisplayName(world.me.teamId, world.me.level)
  add(items, 'number', ask === 'debut' ? '유니폼과 모자를 준비했습니다. 등번호를 골라 주세요.' : `${club}에서 쓸 등번호를 고릅니다`,
    { from: 'front', title: ask === 'debut' ? '착용식' : '등번호', ref: 'number' })
}

const talkRef = (w: World, t: Talk) => `${w.year}:${t.teamId}:${t.kind}:${t.round}`
const live = (t: Talk) => t.state === 'open' || t.state === 'final'

const talkText = (t: Talk) => `${teamDisplayName(t.teamId, 'MLB')}의 ${t.terms.minor ? '마이너 계약 ' : ''}제안: 연봉 ${Math.round(t.terms.salaryK / 10)}만 달러, ${t.terms.years}년`
const liveTalk = (world: World, item: AgendaItem) => world.me.talks.find(t => live(t) && item.ref!.startsWith(`${world.year}:${t.teamId}:${t.kind}:`))

function addTalks(world: World, items: AgendaItem[], talks: Talk[]): void {
  for (const t of talks) add(items, 'talk', talkText(t), { from: 'front', ref: talkRef(world, t) })
}

/** 항목에 보여 줄 글. 협상 항목은 협상 패널에서 역제안이 오갔을 수 있으니 지금 조건으로 다시 만든다. */
export const liveText = (world: World, item: AgendaItem): string => {
  const t = item.kind === 'talk' ? liveTalk(world, item) : undefined
  return t ? talkText(t) : item.text
}

function pendingText(world: World, kind: 'position' | 'pitchOffer' | 'consent' | 'trade' | 'choice'): string {
  const me = world.me
  if (kind === 'pitchOffer') return pitchOfferLine(world.me.pendingPitch!)
  if (kind === 'position') return `감독이 ${POSITION_KO[me.pendingOffer!.position]} ${me.pendingOffer!.kind === 'change' ? '포지션 변경' : '연습'}을 권합니다.\n${positionReason(world, me.pendingOffer!)}`
  if (kind === 'consent') return `프런트가 마이너행(${teamDisplayName(me.teamId, me.pendingConsent!.to)})을 요청합니다. 동의가 필요합니다${me.pendingConsent!.reason === 'service' ? '. 서비스 5년 이상이라 거부할 수 있지만, 성적이 아주 나쁘면 40인에서 제외(DFA)될 수 있습니다' : ''}${me.pendingConsent!.why ? `\n${me.pendingConsent!.why}` : ''}`
  if (kind === 'trade') return `${teamDisplayName(me.pendingTrade!.to, me.level)} 트레이드(상대: ${world.players[me.pendingTrade!.swapped]?.name ?? '-'})를 추진합니다. 거부권이 있어 동의가 필요합니다${me.pendingTrade!.why ? `\n${me.pendingTrade!.why}` : ''}`
  return CHOICE_TEXT[me.choice!.kind]
}

const choiceKey = (w: World) => `${w.year}:${w.me.choice!.kind}`
const BLOCKING: AgendaKind[] = ['trade', 'consent', 'choice']
/** 입단식·착용식·기자회견·감독 면담. 끝내야 그날 라인업을 짠다 */
export const isWelcome = (i: AgendaItem): boolean => i.kind === 'number' || i.ref === 'debut' || /:(debut|meet)\./.test(i.ref ?? '')

/**
 * 아침에 짠 오늘 라인업을 다시 짠다. 경기 전에 출전·타순·불펜 보직을 바꾸는 요청이 받아들여졌을 때 쓴다.
 * 이미 경기를 치렀거나 그날 일정이 아니면 아무것도 하지 않는다(그 요청은 다음 경기부터 적용된다).
 */
export async function refreshLineup(world: World, decisions: Decisions): Promise<void> {
  const a = world.agenda
  if (!a || a.stage !== 'morning' || !a.side || a.report || a.dayIndex !== world.dayIndex) return
  const l = await askLineup(world, decisions)
  if (!l) return
  a.call = l.call; a.side = snapshotSide(l.side)
  if (l.second) a.side2 = snapshotSide(l.second); else delete a.side2
  const meeting = a.items.find(i => i.kind === 'meeting') // 둘째 줄부터(상대·날씨)는 그대로 둔다
  if (meeting) meeting.text = `${l.event.text}${meeting.text.includes('\n') ? meeting.text.slice(meeting.text.indexOf('\n')) : ''}`
}

/**
 * 오늘 아침 일정. 이적·통보·계약 선택이 남아 있으면 그것(과 협상)만 담고 planned가 false다.
 * 그 항목들을 끝낸 뒤 다시 부르면 그때의 팀으로 나머지를 붙인다.
 */
export async function openDay(world: World, decisions: Decisions): Promise<Agenda> {
  fixNumbers(world)
  const old = world.agenda
  if (invitePending(world)) {
    if (old && (old.stage === 'evening' || old.items.some(i => i.ref === 'invite'))) return old
    return (world.agenda = startInvite(world))
  }
  if (inEvent(world)) {
    if (old?.intl !== undefined && (old.stage === 'evening' || old.intl === eventDay(world))) return old
    return (world.agenda = await startEventDay(world, decisions))
  }
  if (world.phase === 'offseason') {
    if (old && (old.stage === 'evening' || (old.year === world.year && old.week === world.offseasonWeek))) return old
    return (world.agenda = startWeek(world))
  }
  const a = old && (old.stage === 'evening' || (old.year === world.year && old.dayIndex === world.dayIndex)) ? old : startDay(world)
  if (a.stage === 'morning' && !a.planned && a.items.every(i => !(BLOCKING.includes(i.kind) || isWelcome(i)) || isDone(world, i))) await planDay(world, a, decisions)
  return (world.agenda = a)
}

/** 하루 일정 밖에서 생긴 일(관리자 모드)을 지금 일정에 반영한다 */
export async function syncAgenda(world: World, decisions: Decisions, events: CareerEvent[]): Promise<void> {
  if (!world.agenda) return
  if (invitePending(world)) { await openDay(world, decisions); return }
  // 시즌 아침은 소속·라인업이 달라졌을 수 있어 일정을 다시 짠다
  const morning = world.agenda.stage === 'morning', rebuild = morning && world.agenda.week === undefined && world.agenda.intl === undefined && world.phase !== 'offseason'
  // 다시 짜는 일정에 없는, 아직 답하지 않은 대화는 옮겨 온다
  const unanswered = rebuild ? world.agenda.items.filter(i => i.kind === 'chat' && !isDone(world, i)) : []
  if (rebuild) { delete world.agenda; await openDay(world, decisions) }
  const a = world.agenda!, extra: AgendaItem[] = [...unanswered]
  if (!isFreeAgent(world) || world.me.talks.length) addPending(world, extra)
  const answer = ['trade', 'consent', 'choice'] as const
  const fresh = [...extra, ...itemsFromEvents(world, events).filter(i => !(answer as readonly string[]).includes(i.kind))]
    .filter(i => !a.items.some(x => !isDone(world, x) && x.kind === i.kind && (x.ref ?? x.text) === (i.ref ?? i.text)))
    .map((i, n) => ({ ...i, id: `${i.kind}:${a.items.length + n}` }))
  // 아침에는 훈련·주 넘김보다 먼저 본다
  const at = morning ? a.items.findIndex(i => !isDone(world, i)) : -1
  if (at < 0) a.items.push(...fresh)
  else a.items.splice(at, 0, ...fresh)
}

/** 대회·AFL 발탁: 내 팀 명단을 보여 주고 참가할지 묻는다 */
/** 빈 아침 일정. items는 뒤에 채워 넣어도 된다 */
const morningOf = (world: World, planned: boolean, items: AgendaItem[], extra: Partial<Agenda> = {}): Agenda =>
  ({ year: world.year, dayIndex: world.dayIndex, stage: 'morning', planned, items, action: null, call: null, side: null, report: null, ...extra })

/** 훈련 항목. 다친 날은 훈련 대신 메디컬의 재활 훈련을 받는다(고르지 않는다) */
function addTraining(world: World, a: Agenda): void {
  const injury = world.status[world.me.playerId].injury
  if (!injury) return add(a.items, 'training', '오늘 할 훈련을 고릅니다')
  a.action = { kind: 'rest' }
  const plan = rehabPlan(world)
  add(a.items, 'notice', `${injury.name}: ${injury.daysLeft}일 남았습니다\n${plan ? `${plan.title} — ${plan.text}` : ''}`.trim(), { from: 'medical', title: '재활 훈련' })
}

function startInvite(world: World): Agenda {
  const items: AgendaItem[] = [], league = world.afl && LEAGUES[leagueKey(world.afl)], name = league ? league.name : TOURNAMENT_KO[world.intl!.kind]
  const ask = world.afl?.league ? `${name}에 참가할까요? 성적이 좋으면 40인 보호와 개막 로스터 판단에 보탬이 되지만, 다음 시즌 초에 피로가 남고 다칠 위험이 오릅니다.${world.afl.terms ? ' 구단 조건은 아래와 같습니다.' : ''}` : world.afl ? '애리조나 가을 리그에 참가할까요? 거절하면 프런트의 신뢰가 조금 내려갑니다.' : `대표팀에 발탁됐습니다. ${name}(개최국: ${intlHosts(world, world.intl!).map(h => HOST_KO[h]).join('·')})에 참가할까요? 참가하면 인기도가 오르고, 거절하면 내려갑니다.`
  add(items, 'announce', withChecks(ask, ...(world.afl?.terms ? termsItems(world.afl.terms).map(x => check('·', x)) : [])), { from: 'front', title: `${name} ${world.afl?.league ? '초청' : '명단 발표'}`, ref: 'invite', roster: rosterLines(world, eventSide(world).ids) })
  return morningOf(world, true, items)
}

async function startEventDay(world: World, decisions: Decisions): Promise<Agenda> {
  const items: AgendaItem[] = []
  const g = eventGame(world)
  const a = morningOf(world, true, items, { intl: eventDay(world) })
  const opponent = g ? `${g.opponent} · ${g.home ? '홈' : '원정'}` : ''
  const notice = eventNotice(world)
  if (notice) add(items, 'notice', notice.text, { title: notice.title })
  const l = await askLineup(world, decisions)
  if (l) {
    a.call = l.call; a.side = snapshotSide(l.side)
    add(items, 'meeting', `${l.event.text}\n${opponent}`)
  }
  addTraining(world, a)
  if (g) add(items, 'game', opponent)
  return a
}

function pend(world: World, items: AgendaItem[], kind: 'position' | 'pitchOffer' | 'consent' | 'trade' | 'choice', from: NpcRole): void {
  add(items, kind, pendingText(world, kind), { from })
}

/** 답을 기다리는 이적·통보·계약 선택과 아직 안 본 협상 */
function addPending(world: World, items: AgendaItem[]): void {
  const me = world.me
  if (me.pendingTrade) pend(world, items, 'trade', 'front')
  if (me.pendingConsent) pend(world, items, 'consent', 'front')
  if (me.choice && me.seenChoice !== choiceKey(world)) pend(world, items, 'choice', 'front')
  addTalks(world, items, me.talks.filter(t => live(t) && !me.seenTalks?.includes(talkRef(world, t))))
}

/** 캠프 명단 발표와 함께 내가 어느 캠프로 가는지 알린다 */
function campNotice(world: World): string {
  const camp = campOf(world)
  const text = `메이저리그 스프링캠프 명단이 발표됐습니다. ${camp === 'MLB' ? '메이저 캠프에 합류합니다.'
    : camp ? `명단에 들지 못해 ${camp} 캠프로 합류합니다.` : '부상으로 캠프 경기에는 나가지 않습니다.'}`
  return withChecks(text, campReason(world))
}

/** 비시즌 한 주의 일정. 답할 것을 먼저 두고, 마지막 '이번 주' 항목에서 주를 넘긴다. */
function startWeek(world: World): Agenda {
  const me = world.me, week = world.offseasonWeek
  if (me.retired) throw new Error('일정을 만들 수 없는 때입니다')
  const items: AgendaItem[] = []
  // 1월에 시작한 새 게임의 첫 아침: 입단식과 면담
  const hello = me.debut ? welcomeOf(world) : null
  if (hello) {
    add(items, 'notice', hello.notice!, { title: '입단식', ref: 'debut' }); addNumber(world, items)
    for (const c of hello.chats) add(items, 'chat', c.facts, { from: c.role, title: c.title, ref: c.id })
  }
  addPending(world, items)
  addNumber(world, items)
  if (me.pendingOffer) pend(world, items, 'position', 'manager')
  if (me.pendingPitch) pend(world, items, 'pitchOffer', 'coach')
  for (const c of ceremonyCards(world, week)) add(items, 'award', c.text, { title: c.title, groups: c.groups })
  // 스타일·보직·포지션은 비시즌을 여는 면담에서 한 번 정한다
  if (week === 0 && !me.offMet && !isFreeAgent(world))
    add(items, 'offmeet', '올겨울에 바꾸고 싶은 것이 있으면 말해 주세요. 면담을 마치면 다음 비시즌까지는 바꿀 수 없습니다.', { from: 'manager' })
  const early = week === EARLY_CAMP.week && me.earlyCamp?.year !== world.year ? earlyCampKind(world) : null
  if (early) add(items, 'earlycamp', early === 'rehab'
    ? '스프링캠프 전에 2주 동안 재활 캠프를 엽니다. 부상 회복을 당기고, 마치면 시즌 초에 다칠 위험이 줄어듭니다. 대신 훈련량은 절반입니다. 참가할까요?'
    : '스프링캠프 전에 2주 동안 유망주 집중 캠프를 엽니다. 훈련량이 두 배가 되지만, 시즌 초 3주는 다칠 위험이 조금 높아집니다. 참가할까요?',
    { from: early === 'rehab' ? 'medical' : 'coach', ref: early })
  if (week === OFFSEASON.camp - 1 && !me.campDay && !me.freeAgent) add(items, 'announce', campNotice(world), { from: 'front', title: '스프링캠프 명단 발표', roster: rosterLines(world, campRoster(world)) })
  const days = campDays(world)
  const game = days ? ` · ${week === OFFSEASON.camp - 1 ? '청백전' : '시범경기'} ${campGameNo(world).join('/')}` : ''
  add(items, 'week', weekText(world), { title: `비시즌 ${week + 1}/${OFFSEASON.weeks}주 · ${weekDate(week)}${game}` })
  return morningOf(world, true, items, { week })
}

function startDay(world: World): Agenda {
  const me = world.me
  if (me.retired || world.phase === 'offseason') throw new Error('일정을 만들 수 없는 때입니다')
  const items: AgendaItem[] = []
  if (!isFreeAgent(world)) addPending(world, items)
  return morningOf(world, false, items)
}

async function planDay(world: World, a: Agenda, decisions: Decisions): Promise<void> {
  const me = world.me, items = a.items
  // 다른 곳에서 답한 선택이 나중에 되살아나지 않게
  for (const i of items) if (BLOCKING.includes(i.kind)) i.done = true
  if (isFreeAgent(world)) {
    // 기한 전에는 처음 보는 제안만 일정에 올리고(본 것은 계약 줄에 있다) 훈련을 할 수 있다. 마지막 날에는 모두 답해야 한다
    const wait = !mustDecide(world)
    addTalks(world, items, faOffers(world).filter(t => !items.some(i => i.ref === talkRef(world, t)) && !(wait && me.seenTalks?.includes(talkRef(world, t)))))
    if (wait) addTraining(world, a)
    a.planned = true
    return
  }
  const hello = welcomeOf(world)
  if (hello) {
    if (hello.notice) { add(items, 'notice', hello.notice, { title: '입단식', ref: 'debut' }); addNumber(world, items) }
    for (const c of hello.chats) add(items, 'chat', c.facts, { from: c.role, title: c.title, ref: c.id })
    addNumber(world, items) // 이적은 면담 뒤
    return // planned가 아니다. 끝낸 뒤 다시 부르면 그날 일정을 짠다
  }
  addNumber(world, items)
  // 불펜 보직은 그날 경기부터 적용되니 경기 전에 감독이 알린다. 알렸으면 저녁에는 다시 알리지 않는다
  ensurePen(world); patchPen(world); patchOrder(world)
  for (const told of [penTalk(world), batTalk(world)]) if (told) { const c = queueChat(world, told.topic, told.facts, told.ctx); add(items, 'chat', c.facts, { from: c.role, title: c.title, ref: c.id }) }
  const { games, injury } = dayBrief(world)
  const playing = injury ? [] : games.filter(g => !g.weather?.rain) // 더블헤더면 둘
  // 부상 중에도 감독을 불러야 plain stepDay와 같은 라인업이 된다. 미팅·경기 항목만 뺀다
  const l = await askLineup(world, decisions)
  if (l) {
    a.call = l.call; a.side = snapshotSide(l.side)
    if (l.second) a.side2 = snapshotSide(l.second)
    const first = playing[0]
    if (first) {
      const w = first.weather!
      add(items, 'meeting', `${l.event.text}\n${first.opponent} · ${first.home ? '홈' : '원정'} · ${w.indoor ? '실내' : `${w.tempC}℃`}`)
    }
  }
  // 경기 전 면담: 오늘 기용(감독), 몸 상태(메디컬). 라인업은 이미 짰으니 답에 따라 다시 짠다
  const usage = l ? morningUsageTalk(world, l.side, world.dayIndex) : null
  const body = bodyTalks(world, { dayIndex: world.dayIndex, myGame: playing.length ? { postponed: false } : null } as unknown as DayReport)
  addMorningTalks(world, items, [...(usage ? [usage] : []), ...body])
  if (me.pendingOffer) pend(world, items, 'position', 'manager')
  if (me.pendingPitch) pend(world, items, 'pitchOffer', 'coach')
  if (me.ilNotice) { delete me.ilNotice; if (world.status[me.playerId].il) add(items, 'notice', '정밀 검사 결과에 따라 부상자 명단에 올랐습니다', { from: 'medical', title: ROLE_TITLE.medical }) }
  addTraining(world, a)
  const stars = world.phase === 'season' && world.schedule[world.dayIndex]?.kind === 'allstar' && !injury ? world.allStars : null
  const league = stars?.NL.includes(me.playerId) ? '내셔널리그' : stars?.AL.includes(me.playerId) ? '아메리칸리그' : null
  if (league) add(items, 'game', `올스타전 · ${league}`)
  playing.forEach((g, n) => add(items, 'game', `${g.opponent} · ${g.home ? '홈' : '원정'}`, playing.length > 1 ? { title: `경기 ${n + 1}` } : {}))
  a.planned = true
}

/** 아침 면담의 답이 오늘 라인업을 바꾼다(선발·타순·휴식): 답한 뒤 라인업을 다시 짠다 */
export const LINEUP_TALKS: TopicId[] = ['usage.bench', 'usage.slot', 'medical.fatigue']

/** 아침 면담을 만들어 일정 항목으로 올린다. 경기 뒤 판정은 같은 날 쿨다운과 열린 대화로 건너뛴다 */
function addMorningTalks(world: World, items: AgendaItem[], found: Pending[]): void {
  for (const e of openTalks(world, found.filter(p => !isCool(world, p.topic, world.dayIndex)), { fast: false, day: world.dayIndex })) {
    const c = e.chat ? world.me.chats?.find(x => x.id === e.chat) : undefined
    if (c) add(items, 'chat', c.facts, { from: c.role, title: c.title, ref: c.id })
  }
}

export const chatOf = (world: World, item: AgendaItem): Chat | undefined =>
  item.kind === 'chat' ? world.me.chats?.find(c => c.id === item.ref && !chatGone(world, c)) : undefined

/** 처리했거나, 가리키던 대기 상태가 다른 곳에서 이미 사라진 항목 */
export function isDone(world: World, item: AgendaItem): boolean {
  if (item.done) return true
  const me = world.me
  switch (item.kind) {
    case 'announce': return item.ref === 'invite' && !invitePending(world)
    case 'position': return !me.pendingOffer
    case 'pitchOffer': return !me.pendingPitch
    case 'consent': return !me.pendingConsent
    case 'trade': return !me.pendingTrade
    case 'choice': return !me.choice
    case 'chat': return !chatOf(world, item)
    case 'talk': {
      const [, teamId, kind] = item.ref!.split(':')
      return !me.talks.some(t => t.teamId === teamId && t.kind === kind && live(t))
    }
    default: return false
  }
}

export function currentItem(world: World): AgendaItem | null {
  return world.agenda?.items.find(i => !isDone(world, i)) ?? null
}

export async function chooseTraining(world: World, action: MyAction): Promise<void> {
  const item = currentItem(world)
  if (item?.kind !== 'training') throw new Error('지금은 훈련을 고를 수 없습니다')
  const a = world.agenda!
  const before = new Set(world.news)
  applyAction(world, action) // 못 하는 훈련이면 여기서 던진다
  a.told = withTold(world, before, [])
  a.action = action; a.trained = true; item.done = true
}

export function resolveItem(world: World, id: string, answer: string): void {
  const item = currentItem(world)
  if (!item || item.id !== id) throw new Error('지금 처리할 항목이 아닙니다')
  const { kind } = item
  // 선택지는 answerChat이 상태를 바꾸기 전에 확인한다
  if (kind === 'chat') {
    const before = new Set(world.me.chats), chat = chatOf(world, item)
    // 본 내용은 답하기 전에 뜨고, 대답이 받아들여진 뒤에 남긴다
    const seen = chat && { picked: answer, chat: structuredClone(chat), options: TOPICS[chat.topic].options(world, chat).map(({ id, label }) => ({ id, label })) }
    answerChat(world, item.ref!, answer)
    if (seen) item.answered = seen
    item.done = true
    // 대답이 부른 대화(이적 요청 → 논란)는 바로 뒤에 잇는다
    const items = world.agenda!.items
    const next = (world.me.chats ?? []).filter(c => !before.has(c))
      .map((c, i): AgendaItem => ({ id: `chat:${items.length + i}`, kind: 'chat', from: c.role, title: c.title, text: c.facts, done: false, ref: c.id }))
    items.splice(items.indexOf(item) + 1, 0, ...next)
    return
  }
  if (kind === 'number' && /^pick:\d+$/.test(answer)) {
    const why = setMyNumber(world, Number(answer.slice(5)))
    if (why) throw new Error(why)
    item.answered = { picked: answer }
    item.done = true
    return
  }
  const allowed = kind === 'position' || kind === 'pitchOffer' || kind === 'consent' || kind === 'trade' ? ['yes', 'no']
    : kind === 'choice' ? ['yes', 'no', 'later']
    : kind === 'talk' ? (mustDecide(world) ? [] : ['ok', 'later']) // 시즌 중 FA의 기한 마지막 날에는 미룰 수 없다
    : kind === 'earlycamp' ? ['join', 'skip']
    : kind === 'training' || kind === 'game' || kind === 'week' || item.ref === 'invite' ? [] : ['ok']
  if (!allowed.includes(answer)) throw new Error(`할 수 없는 대답입니다: ${answer}`)
  const yes = answer === 'yes'
  item.text = liveText(world, item) // 답하면 대기 상태가 사라지니 본 문구를 남긴다
  item.answered = { picked: answer }
  if (kind === 'position') respondPosition(world, yes)
  else if (kind === 'pitchOffer') respondPitch(world, yes)
  else if (kind === 'consent') respondConsent(world, yes)
  else if (kind === 'trade') respondTrade(world, yes)
  else if (kind === 'choice') { if (answer === 'later') world.me.seenChoice = choiceKey(world); else respondChoice(world, yes) }
  else if (kind === 'talk') {
    // 협상 패널에서 역제안했으면 round가 올랐으니 지금 협상의 키를 남긴다
    const t = liveTalk(world, item)!
    ;(world.me.seenTalks ??= []).push(talkRef(world, t))
  }
  else if (kind === 'offmeet') world.me.offMet = true
  else if (kind === 'number') keepMyNumber(world)
  else if (kind === 'earlycamp') world.me.earlyCamp = { year: world.year, kind: item.ref as EarlyCampKind, joined: answer === 'join' }
  item.done = true
}

export function canPlay(world: World): boolean {
  const a = world.agenda
  // between: 더블헤더 1차전을 치르고 2차전을 기다린다
  return (a?.stage === 'morning' || a?.stage === 'between') && !!a.planned && a.items.every(i => i.kind === 'game' || i.kind === 'week' || isDone(world, i))
}

/** 일정을 넘기는 동안 누군가(기사 말고)가 알려 온 소식을 이벤트에 합친다. 말한 사람이 생기면 일정 항목이 된다 */
function withTold(world: World, before: ReadonlySet<NewsItem>, events: CareerEvent[]): CareerEvent[] {
  const out = [...events]
  for (const n of world.news) {
    if (before.has(n) || !n.from || n.from === 'media' || n.kind === 'media' || n.ceremony) continue
    const i = out.findIndex(e => (e.news ?? e.text) === n.text || e.text === n.text)
    if (i < 0) out.push({ kind: 'news', text: n.text, from: n.from })
    else if (!out[i].from && out[i].kind !== 'consent') out[i] = { ...out[i], from: n.from }
  }
  return out
}

/** 같은 내용을 일정 항목이 묻는 알림(계약 제안·선택, 대회·AFL 발탁)은 뺀다 */
export function dropEchoes(world: World, events: CareerEvent[]): CareerEvent[] {
  const asked: AgendaItem[] = []
  addPending(world, asked)
  return events.filter(e => !(e.kind === 'offer' && asked.length) && !(invitePending(world) && /발탁|AFL 명단에 뽑|윈터리그의 초청/.test(e.text)))
}

/** 하루를 진행한다. 일정 항목이 되지 않은 이벤트를 돌려주니 화면이 보여 준다. 캠프 주는 하루에 한 경기이고 wholeWeek면 남은 경기를 모두 치른다 */
export async function runDay(world: World, decisions: Decisions, wholeWeek = false): Promise<CareerEvent[]> {
  if (!canPlay(world)) throw new Error('아침 일정을 먼저 끝내야 합니다')
  const a = world.agenda!
  const before = new Set(world.news)
  if (a.week !== undefined) {
    const played: ReturnType<typeof playCampDay>[] = []
    const days = campDays(world)
    const myStatus = world.status[world.me.playerId], hurtBefore = !!myStatus.injury
    while ((world.me.campDay ?? 0) < days) { played.push(playCampDay(world)); if (!wholeWeek) break }
    const card = a.items.find(i => i.kind === 'week')
    if (card && played.length) card.text = card.text.replace(/\n지금까지[^\n]*$/, '') + springLine(world)
    const hurtEvents: CareerEvent[] = []
    await bodyCheck(world, decisions, hurtBefore, noteInto(world, hurtEvents), hurtEvents)
    if (!hurtBefore && myStatus.injury?.camp) myStatus.injury.fresh = true // 방금 알린 부상은 이번 주에 낫지 않고 다음 캠프 주부터 낫는다
    const over = (world.me.campDay ?? 0) >= days // 캠프 주는 마지막 경기까지 치러야 주를 넘긴다
    const events = [...hurtEvents, ...(over ? withTold(world, before, await advanceWeek(world, decisions, () => trainWeek(world))) : [])]
    for (const i of a.items) i.done = true
    const added = itemsFromEvents(world, events)
    if (played.length) add(a.items, 'camp', played.map(x => `${x.title}\n${x.text}`).join('\n\n'), {})
    if (played.length) a.items.at(-1)!.done = !added.length // 다른 알릴 것이 있으면 결과부터 확인한다
    if (played.some(x => x.cutMe)) add(a.items, 'notice', '이번에는 마이너 캠프로 내려가서 준비하게. 개막까지 계속 지켜보겠네.', { from: 'manager', title: '감독' })
    // 보여 줄 것이 없으면 바로 다음 주 일정으로 넘어간다
    if (added.length || played.length) { a.stage = 'evening'; a.items.push(...added) } else delete world.agenda
    return dropEchoes(world, events.filter(e => !isItemEvent(e)))
  }
  const action: MyAction = a.action ?? { kind: 'rest' }
  const step: { report: DayReport | null; events: CareerEvent[]; half?: true } = a.intl !== undefined ? await stepIntlDay(world, action, decisions, { call: a.call, mySide: a.side, trained: a.trained })
    : await stepDay(world, action, decisions, { trained: a.trained, prepared: { call: a.call, mySide: a.side, mySide2: a.side2 }, pause: true })
  const { report, events: happened, half } = step
  if (half) {
    // 더블헤더 1차전을 치렀다: 2차전 항목만 남기고, 그 사이에 생긴 알림을 그 앞에 넣는다(항목은 앞에서부터 처리한다)
    const last = a.items.filter(i => i.kind === 'game').at(-1)
    for (const i of a.items) if (i !== last) i.done = true
    a.stage = 'between'; a.report = report
    const events = withTold(world, before, [...(a.told ?? []), ...happened])
    delete a.told // 아침에 미뤄 둔 통보는 여기서 붙였다
    a.items.splice(last ? a.items.indexOf(last) : a.items.length, 0, ...itemsFromEvents(world, events))
    return events.filter(e => !isItemEvent(e))
  }
  a.stage = 'evening'; a.report = report
  // 저녁에 같은 종류의 대기 상태가 새로 생겨도 아침 항목이 되살아나지 않게
  for (const i of a.items) i.done = true
  const events = withTold(world, before, [...(a.told ?? []), ...happened])
  a.items.push(...itemsFromEvents(world, events))
  return events.filter(e => !isItemEvent(e))
}

export const canNextDay = (world: World): boolean => world.agenda?.stage === 'evening' && currentItem(world) === null

/** 저녁을 끝낸다. 탈락했거나 대회가 끝난 날이면 대회를 마무리하고 그 소식을 돌려준다. */
export function nextDay(world: World): CareerEvent[] {
  if (!canNextDay(world)) throw new Error('저녁 일정을 먼저 끝내야 합니다')
  const intl = world.agenda!.intl !== undefined
  delete world.agenda
  return intl && inEvent(world) && eventOver(world) ? concludeEvent(world) : []
}

/** 경기 없는 날은 마지막 항목을 끝내면 바로 하루를 마치고 '다음 날'을 기다린다. 해당 없으면 null */
export async function finishQuietDay(world: World, decisions: Decisions): Promise<CareerEvent[] | null> {
  const a = world.agenda
  // 항목이 하나도 없는 아침은 누른 것이 없으니 '하루 마치기'로 넘긴다
  if (!a || a.week !== undefined || !a.items.length || a.items.some(i => i.kind === 'game') || !canPlay(world)) return null
  return runDay(world, decisions)
}

/** 누를 항목이 없는 날의 '다음 날': 하루를 마치고, 저녁에 확인할 것이 없으면 바로 넘어간다 */
export async function advanceEmptyDay(world: World, decisions: Decisions): Promise<CareerEvent[]> {
  const events = await runDay(world, decisions)
  if (!world.agenda!.items.length) events.push(...nextDay(world))
  return events
}

/** 빠르게 넘기고, 이벤트 때문에 멈췄으면 그날의 저녁 일정을 띄운다. */
export async function fastAgenda(world: World, mode: FastMode, decisions: Decisions): Promise<{ days: number; stoppedFor: CareerEvent['kind'] | 'done'; events: CareerEvent[]; told: string[] }> {
  if (world.agenda?.stage === 'evening' && currentItem(world)) throw new Error('저녁 일정을 먼저 끝내야 합니다')
  if (world.agenda?.stage === 'between' || world.midday) throw new Error('더블헤더 2차전을 먼저 치러야 합니다')
  const morning = world.agenda
  if (world.me.debut || morning?.items.some(i => (isWelcome(i) || i.kind === 'offmeet') && !isDone(world, i))) throw new Error('입단식·감독 면담·등번호를 먼저 끝내야 합니다')
  delete world.agenda
  const before = new Set(world.news)
  let r
  try { r = await fastForward(world, mode, decisions, morning?.stage === 'morning' && morning.trained ? morning.action! : undefined) } catch (e) { if (morning) world.agenda = morning; throw e } // 실패하면 아침 일정을 되돌린다
  const { days, stoppedFor, events } = r
  const all = withTold(world, before, [...(morning?.stage === 'morning' ? morning.told ?? [] : []), ...events]) // 건너뛴 날에 온 통보도 남긴다
  const items = stopEvent(events) || all.length > events.length ? itemsFromEvents(world, all) : []
  if (items.length) world.agenda = { year: world.year, dayIndex: world.dayIndex - 1, stage: 'evening', planned: true, items, action: null, call: null, side: null, report: null }
  // told: 일정 항목이 일러 주는 일. 같은 소식을 알림에 또 띄우지 않는다
  return { days, stoppedFor, events: items.length ? all.filter(e => !isItemEvent(e)) : events, told: items.length ? all.filter(isItemEvent).map(e => e.news ?? e.text) : [] }
}

// 기사(media 소식)는 읽을거리라 일정에 넣지 않고 소식함에만 둔다
const isItemEvent = (e: CareerEvent) => (!!e.from && !(e.kind === 'news' && e.from === 'media')) || e.kind === 'consent' || e.kind === 'positionOffer' || e.kind === 'pitchOffer'

/** 대사(from)와 대답할 선택이 있는 이벤트만 일정 항목이 된다. 지금 일정 뒤에 붙일 항목을 돌려준다. */
export function itemsFromEvents(world: World, events: CareerEvent[]): AgendaItem[] {
  const me = world.me
  const items = [...(world.agenda?.items ?? [])], start = items.length
  for (const e of events) {
    if (!isItemEvent(e)) continue
    // 프런트의 동의 요청은 트레이드(veto 표시)와 마이너행 둘 중 하나, 말하는 사람이 없는 동의 요청은 계약 선택
    const kind: AgendaKind = e.kind === 'pitchOffer' && me.pendingPitch ? 'pitchOffer' : e.kind === 'positionOffer' && me.pendingOffer ? 'position'
      : e.kind !== 'consent' ? 'notice'
      : !e.from ? (me.choice ? 'choice' : 'notice')
      : me.pendingTrade && e.veto ? 'trade'
      : me.pendingConsent ? 'consent' : 'notice'
    const from = e.from ?? (e.kind === 'positionOffer' ? 'manager' : 'front')
    const chat = e.chat ? me.chats?.find(c => c.id === e.chat) : undefined
    if (chat) { add(items, 'chat', chat.facts, { from: chat.role, title: chat.title, ref: chat.id }); continue }
    if (e.roster) { add(items, 'announce', e.text, { from, title: e.title, roster: e.roster }); continue }
    add(items, kind, kind === 'trade' || kind === 'consent' ? pendingText(world, kind) : e.text, { from, title: kind === 'notice' ? e.title ?? ROLE_TITLE[from] : TITLE[kind] })
  }
  return items.slice(start)
}
