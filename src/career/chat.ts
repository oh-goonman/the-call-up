import { adjustTrust, npcOf, remember, ROLE_KO, type NpcRole } from '../npc/state'
import type { FieldPosition } from '../sim/types'
import type { Decisions } from './decisions'
import type { CareerEvent } from './events'
import { absDay, roll, trustHigh } from './form'
import { addUsage, nextGameDay } from './lineup'
import { addRisk } from './medical'
import { openTalk } from './negotiation'
import { serviceYears } from './roster'
import { ARB_MIN_SERVICE, TALK } from './rules'
import { addBoost } from './training'
import { addNews, clubKey, type ClubKey, type Rating, type World } from './world'

export type TopicId =
  | 'usage.bench' | 'usage.slot'
  | 'form.shortCold' | 'form.shortHot' | 'form.longCold' | 'form.longHot'
  | 'coach.direction' | 'coach.tech' | 'coach.position'
  | 'media.interview' | 'media.controversy'
  | 'medical.injury' | 'medical.rehab' | 'medical.fatigue' | 'medical.checkup'
  | 'front.notice' | 'front.review' | 'front.trade'
export type Chat = { id: string; topic: TopicId; role: NpcRole; title: string; facts: string; line: string | null; ctx: Record<string, number | string>; club?: ClubKey }
export type ChatOption = { id: string; label: string; auto?: true }
type Topic = {
  role: NpcRole; title: string; light: boolean; cool: number | null; ruleLine: string
  stop?: CareerEvent['kind'] // 가볍지 않은 대화의 이벤트 종류. 기본 'usage'
  skipFast?: true // 빠르게 넘길 때는 만들지 않는다
  options(world: World, chat: Chat): ChatOption[]
  apply(world: World, chat: Chat, optionId: string): void
}

const N = TALK.answer
const M = TALK.medical
const opts = (...list: [id: string, label: string, auto?: true][]) => (): ChatOption[] =>
  list.map(([id, label, auto]) => ({ id, label, ...(auto && { auto }) }))

const isPitcher = (w: World) => w.players[w.me.playerId].position === 'P'
const mine = (w: World) => w.status[w.me.playerId]
const until = (w: World, days = TALK.effectDays) => absDay(w) + days
const nextGame = (w: World) => absDay(w, nextGameDay(w))
const tire = (w: World, d: number) => { mine(w).fatigue = Math.min(100, Math.max(0, mine(w).fatigue + d)) }
const popular = (w: World, d: number) => { w.me.popularity = Math.min(100, Math.max(0, w.me.popularity + d)) }
const move = (w: World, delta: number) => addUsage(w, { order: { delta, until: until(w) } })
const boost = (w: World, rating: Rating | 'all', days?: number) => addBoost(w, { rating, mult: TALK.trainingMult, until: until(w, days) })
/** 타자는 타순을 내리고 투수는 불펜으로 */
const demote = (w: World) => isPitcher(w) ? addUsage(w, { pen: until(w) }) : move(w, N.order)
/** 대답하기 전에 부상이 끝났으면 null */
const hurt = (w: World) => {
  const injury = mine(w).injury, care = w.me.health?.injury
  return injury && care ? { injury, care } : null
}

export const TOPICS: Record<TopicId, Topic> = {
  'usage.bench': {
    role: 'manager', title: '기용', light: false, cool: TALK.cool.usage, ruleLine: '오늘은 벤치에서 지켜봤으면 합니다.',
    options: opts(['accept', '알겠습니다', true], ['ask', '뛰게 해 주세요']),
    apply(w, _, id) {
      if (id === 'accept') adjustTrust(w, 'manager', N.accept)
      else if (trustHigh(w, 'manager')) addUsage(w, { start: nextGame(w) })
      else adjustTrust(w, 'manager', N.refused)
    },
  },
  'usage.slot': {
    role: 'manager', title: '기용', light: false, cool: TALK.cool.usage, ruleLine: '당분간 역할을 이렇게 가져가겠습니다.',
    options: opts(['accept', '맡겨 주세요', true], ['old', '전 자리가 좋습니다']),
    apply(w, { ctx }, id) {
      if (id === 'accept') adjustTrust(w, 'manager', N.accept)
      else if (!trustHigh(w, 'manager')) adjustTrust(w, 'manager', N.refused)
      else if (!isPitcher(w)) move(w, Number(ctx.oldSlot) - Number(ctx.newSlot))
      else addUsage(w, ctx.oldRole === 'SP' ? { start: until(w) } : { pen: until(w) })
    },
  },
  'form.shortCold': {
    role: 'manager', title: '성적', light: true, cool: TALK.cool.short, ruleLine: '요즘 타이밍이 안 맞는 것 같네.',
    options: opts(['more', '더 해 보겠습니다', true], ['rest', '하루 쉬고 싶습니다']),
    apply(w, _, id) {
      if (id === 'more') addBoost(w, { rating: 'all', mult: TALK.trainingMult, until: until(w), uses: 1 })
      else { addUsage(w, { sit: [nextGame(w)] }); tire(w, N.restFatigue) }
    },
  },
  'form.shortHot': {
    role: 'manager', title: '성적', light: true, cool: TALK.cool.short, ruleLine: '요즘 감이 좋군.',
    options: opts(['team', '팀 덕분입니다', true], ['keep', '계속 내보내 주세요']),
    apply(w, _, id) {
      if (id === 'team') adjustTrust(w, 'manager', N.accept)
      else { addUsage(w, { start: until(w, N.keepDays) }); tire(w, N.keepFatigue) }
    },
  },
  'form.longCold': {
    role: 'manager', title: '성적', light: true, cool: TALK.cool.long, ruleLine: '한동안 결과가 좋지 않습니다. 어떻게 하겠습니까?',
    // 신뢰가 낮으면 버티는 쪽이 더 나빠서 자동 대답은 낮춘다
    options: w => { const high = trustHigh(w, 'manager') || undefined; return opts(['stay', '자리에서 버티겠습니다', high], ['lower', '역할을 낮춰 다시 시작하겠습니다', high ? undefined : true])() },
    apply(w, _, id) {
      if (id === 'lower') { adjustTrust(w, 'manager', N.lower); demote(w); boost(w, 'all') }
      else if (!trustHigh(w, 'manager')) {
        demote(w)
        if (!isPitcher(w)) addUsage(w, { sit: [nextGame(w)] })
      }
    },
  },
  'form.longHot': {
    role: 'manager', title: '성적', light: true, cool: TALK.cool.long, ruleLine: '꾸준히 잘해 주고 있어요.',
    options: opts(['same', '지금처럼 하겠습니다', true], ['ask', '중심 타순(선발 자리)을 맡겨 주세요']),
    apply(w, _, id) {
      if (id === 'same') adjustTrust(w, 'manager', N.accept)
      else if (!trustHigh(w, 'manager')) adjustTrust(w, 'manager', N.refused)
      else if (isPitcher(w)) addUsage(w, { start: until(w) })
      else move(w, -N.order)
    },
  },
  'coach.direction': {
    role: 'coach', title: '코칭', light: true, cool: null, ruleLine: '이번 달은 어디에 힘을 쏟겠습니까?',
    options: opts(['weak', '약점을 채우겠습니다', true], ['strong', '강점을 살리겠습니다']),
    apply(w, { ctx }, id) { boost(w, ctx[id] as Rating, Number(ctx.days)) },
  },
  'coach.tech': {
    role: 'coach', title: '코칭', light: true, cool: TALK.cool.tech, ruleLine: '최근 기록에 문제가 보입니다.',
    options: opts(['follow', '처방대로 해 보겠습니다', true], ['own', '제 폼을 지키겠습니다']),
    apply(w, { ctx }, id) {
      if (id === 'own') return adjustTrust(w, 'coach', N.ownForm)
      boost(w, ctx.rating as Rating)
      mine(w).adaptDays = Math.max(mine(w).adaptDays, N.adaptDays)
    },
  },
  'coach.position': {
    role: 'coach', title: '코칭', light: true, cool: TALK.cool.position, ruleLine: '연습한 포지션이 성과를 보이고 있습니다.',
    options: opts(['continue', '계속 연습하겠습니다', true], ['focus', '본 포지션에 집중하겠습니다']),
    apply(w, { ctx }, id) {
      const pos = ctx.pos as FieldPosition, st = mine(w)
      if (id === 'continue') boost(w, 'fielding')
      else { st.practice = st.practice.filter(p => p !== pos); st.exp.fielding = (st.exp.fielding ?? 0) + N.fieldingExp }
      w.me.posMark = { ...w.me.posMark, [pos]: w.players[w.me.playerId].posSkill![pos] }
    },
  },
  'media.interview': {
    role: 'media', title: '인터뷰', light: true, cool: TALK.cool.interview, ruleLine: '오늘 경기에 대해 한마디 부탁드립니다.',
    // good이 없는 예전 저장의 대화는 호재로 본다
    options: (_, { ctx }) => ctx.good === 0
      ? opts(['own', '오늘 결과는 제 책임입니다. 다시 준비해서 나오겠습니다.'], ['deflect', '한 경기로 판단하지 말아 주십시오. 곧 보여 드리겠습니다.'], ['quiet', '지금은 드릴 말씀이 없습니다.', true])()
      : opts(['team', '동료들이 잘 받쳐 준 덕분입니다. 저는 제 몫을 했을 뿐입니다.'], ['self', '준비한 만큼 나온 결과입니다. 앞으로 더 보여 드리겠습니다.'], ['quiet', '한 경기일 뿐입니다. 다음 경기에 집중하겠습니다.', true])(),
    apply(w, { ctx }, id) {
      // 국제전 인터뷰는 구단 감독의 신뢰를 바꾸지 않는다
      const manager = (d: number) => { if (!ctx.intl) adjustTrust(w, 'manager', d) }
      if (id === 'team') manager(N.accept)
      else if (id === 'self') { popular(w, N.popularity); manager(N.boast) }
      else if (id === 'own') { popular(w, N.ownUpPop); manager(N.accept) }
      else if (id === 'deflect') { popular(w, N.deflectPop); manager(N.deflect) }
    },
  },
  'media.controversy': {
    role: 'media', title: '논란', light: true, cool: TALK.cool.controversy, ruleLine: '이번 일에 대한 입장을 듣고 싶습니다.',
    options: opts(['honest', '숨길 생각은 없습니다. 있었던 일을 그대로 말씀드리겠습니다.'], ['cover', '팀 안의 일입니다. 우리끼리 충분히 풀 수 있습니다.'], ['quiet', '지금은 말을 아끼겠습니다. 정리되면 말씀드리겠습니다.', true]),
    apply(w, _, id) {
      if (id === 'honest') { popular(w, N.popularity); adjustTrust(w, 'manager', N.honest); adjustTrust(w, 'coach', N.honest) }
      else if (id === 'cover') adjustTrust(w, 'manager', N.cover)
    },
  },
  'medical.injury': {
    role: 'medical', title: '부상', light: false, cool: null, ruleLine: '무리하지 말고 회복 계획을 정합시다.',
    options: opts(['full', '완전히 낫고 돌아오겠습니다', true], ['rush', '빨리 복귀하겠습니다']),
    apply(w, _, id) {
      const h = hurt(w)
      if (!h || id !== 'rush') return
      const { injury, care } = h
      const days = Math.max(injury.spec.minDays, Math.round(injury.daysLeft * M.rush.mult))
      if (days >= injury.daysLeft) return
      injury.daysLeft = days
      care.rushed = true
    },
  },
  'medical.rehab': {
    role: 'medical', title: '부상', light: false, cool: null, ruleLine: '재활 강도를 정해야 합니다.', stop: 'injury',
    options: opts(['slow', '천천히 하겠습니다', true], ['hard', '강하게 하겠습니다']),
    apply(w, _, id) {
      const h = hurt(w)
      if (!h) return
      const { injury, care } = h
      care.rehab = true
      if (id === 'slow') care.slow = true
      else injury.daysLeft = roll(w, 'rehab.hard', w.dayIndex) < M.hard.p
        ? Math.min(injury.spec.maxDays, Math.round(injury.daysLeft * M.hard.worse))
        : Math.max(1, Math.round(injury.daysLeft * M.hard.better))
    },
  },
  'medical.fatigue': {
    role: 'medical', title: '몸 관리', light: true, cool: M.fatigue.cool, ruleLine: '몸이 많이 지쳐 있습니다.', skipFast: true,
    options: opts(['rest', '쉬겠습니다'], ['fine', '괜찮습니다', true]),
    apply(w, _, id) {
      if (id === 'fine') addRisk(w, M.fatigue.risk, M.fatigue.days)
      else { addUsage(w, { sit: [nextGame(w)] }); tire(w, N.restFatigue) }
    },
  },
  'medical.checkup': {
    role: 'medical', title: '몸 관리', light: true, cool: null, ruleLine: '정기 검진 결과를 말씀드리겠습니다.',
    options: opts(['same', '지금처럼 하겠습니다', true], ['program', '관리 프로그램을 받겠습니다']),
    apply(w, _, id) {
      if (id !== 'program') return
      const { train, risk, days } = M.checkup
      addBoost(w, { rating: 'all', mult: train, until: until(w, days) })
      addRisk(w, risk, days)
    },
  },
  'front.notice': {
    role: 'front', title: '통보', light: false, cool: null, ruleLine: '구단의 결정을 알려 드립니다.',
    options: opts(['ready', '각오를 다지겠습니다', true], ['complain', '납득하기 어렵습니다']),
    apply(w, _, id) { adjustTrust(w, 'front', id === 'ready' ? N.accept : N.refused) },
  },
  'front.review': {
    role: 'front', title: '평가', light: true, cool: null, ruleLine: '지금까지의 평가를 말씀드리겠습니다.',
    options: opts(['meet', '기대에 부응하겠습니다', true], ['better', '더 좋은 대우를 원합니다']),
    apply(w, { ctx }, id) {
      if (id === 'meet') return adjustTrust(w, 'front', TALK.review.meet)
      if (!ctx.good) return adjustTrust(w, 'front', TALK.review.better)
      const st = mine(w)
      // 연장 요청과 같은 조건. extensionAsked는 쓰지 않는다
      const ok = serviceYears(st) >= ARB_MIN_SERVICE && st.contract && st.contract.yearsLeft <= 2
        && roll(w, 'review.ext', w.dayIndex) < TALK.review.p && openTalk(w, 'extension', w.me.teamId, null)
      addNews(w, ok ? '구단이 연장 협상을 제안했습니다' : '지금은 연장을 논의하기 어렵다고 합니다')
    },
  },
  'front.trade': {
    role: 'front', title: '이적', light: true, cool: TALK.cool.trade, ruleLine: '앞으로의 계획을 듣고 싶습니다.',
    options: opts(['request', '트레이드를 요청합니다'], ['stay', '남겠습니다', true]),
    apply(w, _, id) {
      if (id === 'stay') return adjustTrust(w, 'front', TALK.trade.stay)
      w.me.tradeRequest = { club: clubKey(w.me.teamId, w.me.level), until: until(w, TALK.trade.days) }
      adjustTrust(w, 'front', TALK.trade.front)
      adjustTrust(w, 'manager', TALK.trade.manager)
      // 대기 중인 논란이 있으면 그것으로 갈음한다(같은 날이면 id가 겹친다)
      if (!w.me.chats?.some(c => c.topic === 'media.controversy' && !chatGone(w, c)))
        queueChat(w, 'media.controversy', '트레이드를 요청했다는 이야기가 돌고 있습니다.')
    },
  },
}

export function queueChat(world: World, topic: TopicId, facts: string, ctx: Chat['ctx'] = {}): Chat {
  const { role, title } = TOPICS[topic], today = absDay(world)
  npcOf(world, role)
  const chat: Chat = { id: `${today}:${topic}`, topic, role, title, facts, line: null, ctx, club: clubKey(world.me.teamId, world.me.level) }
  world.me.chats = [...(world.me.chats ?? []), chat]
  world.me.cool = { ...world.me.cool, [topic]: today }
  return chat
}

/** 대화를 건 클럽을 떠났다(FA 포함). club이 없는 옛 저장의 대화는 그대로 둔다 */
export const chatGone = (world: World, chat: Chat): boolean =>
  chat.role !== 'medical' && !chat.ctx?.intl && chat.club !== undefined && (world.me.freeAgent || chat.club !== clubKey(world.me.teamId, world.me.level))

export function answerChat(world: World, chatId: string, optionId: string): void {
  const chat = world.me.chats?.find(c => c.id === chatId)
  if (!chat) throw new Error('없는 대화입니다')
  if (chatGone(world, chat)) { world.me.chats = world.me.chats!.filter(c => c !== chat); return }
  const topic = TOPICS[chat.topic]
  const option = topic.options(world, chat).find(o => o.id === optionId)
  if (!option) throw new Error(`할 수 없는 대답입니다: ${optionId}`)
  topic.apply(world, chat, optionId)
  const memo = `${chat.title}: ${option.label}`
  remember(world, chat.role, memo)
  addNews(world, `${ROLE_KO[chat.role]} ${memo}`)
  world.me.chats = world.me.chats!.filter(c => c !== chat)
}

export function autoAnswer(world: World, chat: Chat): void {
  answerChat(world, chat.id, TOPICS[chat.topic].options(world, chat).find(o => o.auto)!.id)
}

/** day는 올해의 dayIndex */
export const isCool = (world: World, topic: TopicId, day: number, days = TOPICS[topic].cool ?? 0): boolean => {
  const last = world.me.cool?.[topic]
  return last !== undefined && absDay(world, day) - last < days
}

export const chatLine = (chat: Chat): string => chat.line ?? TOPICS[chat.topic].ruleLine

// 대답이 오기 전에 다시 열어도 LLM을 한 번만 부르도록 진행 중인 요청을 잡아 둔다
const pending = new WeakMap<Chat, Promise<string>>()

export async function fillLine(world: World, chatId: string, decisions: Decisions): Promise<string> {
  const chat = world.me.chats?.find(c => c.id === chatId)
  if (!chat) throw new Error('없는 대화입니다')
  if (chat.line !== null) return chat.line
  let asked = pending.get(chat)
  if (!asked) {
    const { role, topic, facts } = chat
    const options = TOPICS[topic].options(world, chat).map(o => o.label)
    asked = decisions.talk({ role, topic, facts, options }).then(r => (chat.line = r.line)).finally(() => pending.delete(chat))
    pending.set(chat, asked)
  }
  return asked
}
