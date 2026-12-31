import { easeWear } from './wear'
import { fromRole } from './news'
import { adjustTrust, npcOf, remember, ROLE_KO, type NpcRole } from '../npc/state'
import type { FieldPosition } from '../sim/types'
import { CHAT_LINES } from './chat-lines'
import type { CareerEvent } from './events'
import { absDay, roll, trustHigh } from './form'
import { addUsage, nextGameDay } from './lineup'
import type { Plan } from './role'
import type { Goal } from './goal'
import { setGoal } from './positions'
import { addRisk, hurt, rushReturn } from './medical'
import { capPraise } from './perf'
import { openTalk } from './negotiation'
import { addPopularity } from './style'
import { serviceYears } from './roster'
import { ARB_MIN_SERVICE, ASK, GM_INTERVAL_DAYS, MID_REVIEW, SLUMP_FX, TALK } from './rules'
import { addBoost, weakestRatings } from './training'
import { myStatus, isPitcher, addNews, clubKey, type ClubKey, type PenRole, type Rating, type World } from './world'

export type TopicId =
  | 'usage.bench' | 'usage.slot' | 'usage.pen'
  | 'form.shortCold' | 'form.shortHot' | 'form.longCold' | 'form.longHot'
  | 'slump.body' | 'slump.confidence' | 'slump.pressure' | 'slump.luck' | 'slump.tactic' | 'slump.skill'
  | 'coach.direction' | 'coach.tech' | 'coach.position'
  | 'media.interview' | 'media.controversy'
  | 'medical.injury' | 'medical.rehab' | 'medical.fatigue' | 'medical.wear' | 'medical.checkup'
  | 'front.notice' | 'front.review' | 'front.trade'
  | 'debut.hello' | 'debut.strength' | 'debut.goal' | 'meet.team'
export type Chat = { id: string; topic: TopicId; role: NpcRole; title: string; facts: string; line: string | null; ctx: Record<string, number | string>; club?: ClubKey }
type ChatOption = { id: string; label: string; auto?: true }
type Topic = {
  role: NpcRole; title: string; light: boolean; cool: number | null
  stop?: CareerEvent['kind'] // 가볍지 않은 대화의 이벤트 종류. 기본 'usage'
  skipFast?: true // 빠르게 넘길 때는 만들지 않는다
  options(world: World, chat: Chat): ChatOption[]
  apply(world: World, chat: Chat, optionId: string): void
}

const N = TALK.answer
const D = TALK.debut
const M = TALK.medical
const opts = (...list: [id: string, label: string, auto?: true][]) => (): ChatOption[] =>
  list.map(([id, label, auto]) => ({ id, label, ...(auto && { auto }) }))

const until = (w: World, days = TALK.effectDays) => absDay(w) + days
const nextGame = (w: World) => absDay(w, nextGameDay(w))
const tire = (w: World, d: number) => { myStatus(w).fatigue = Math.min(100, Math.max(0, myStatus(w).fatigue + d)) }
const move = (w: World, to: number) => addUsage(w, { order: { to, until: until(w) } })
const boost = (w: World, rating: Rating | 'all', days?: number) => addBoost(w, { rating, mult: TALK.trainingMult, until: until(w, days) })
/** 타자는 타순을 내리고 투수는 불펜으로 */
const demote = (w: World) => isPitcher(w, w.me.playerId) ? addUsage(w, { pen: until(w) }) : move(w, N.order)

/** 육성 계획의 효과. 실전 투입은 라인업이 출전을 늘려 주니 여기서는 할 일이 없다 */
function startPlan(w: World, plan: Plan, ctx: Chat['ctx']): void {
  const every = (n: number, days: number) => Array.from({ length: Math.ceil(days / n) }, (_, i) => until(w, i * n))
  if (plan === 'develop') { addUsage(w, { sit: every(D.sitEvery, D.planDays) }); boost(w, 'all', D.planDays) }
  else if (plan === 'rebuild') { addUsage(w, { sit: every(D.rebuildEvery, D.days) }); boost(w, ctx.weak as Rating, D.planDays) }
  // 야수의 진로 재설계는 목표가 바뀌는 것으로 충분하다(연습은 목표가 챙긴다)
  else if (plan === 'convert' && ctx.goal === 'starter') { boost(w, 'stamina', D.planDays); myStatus(w).exp.stamina = (myStatus(w).exp.stamina ?? 0) + D.stamina }
}

/** 기자회견의 세 태도. 인기와 신뢰 가운데 무엇을 얻을지 고른다 */
const press = (humble: string, confident: string, team: string, effect: Record<'humble' | 'confident' | 'team', Partial<Record<'pop' | 'manager' | 'front' | 'media', number>>>): Topic => ({
  role: 'media', title: '기자회견', light: false, cool: null,
  options: opts(['humble', humble, true], ['confident', confident], ['team', team]),
  apply(w, _, id) {
    const { pop, ...trust } = effect[id as keyof typeof effect]
    if (pop) addPopularity(w, pop)
    for (const [role, d] of Object.entries(trust)) adjustTrust(w, role as NpcRole, d)
  },
})

/** 들어준 사람의 신뢰가 효과를 키운다: 신뢰 0이면 절반, 50이면 그대로, 100이면 1.5배 */
const heard = (w: World, role: NpcRole) => 0.5 + npcOf(w, role).trust / 100
/** 부진 진단 대화(자신감): 며칠 동안 부진이 더 빨리 식는다 */
const mend = (w: World, role: NpcRole, power: number) => { myStatus(w).mend = { year: w.year, until: w.dayIndex + SLUMP_FX.days - 1, power: power * heard(w, role) } }
/** 부진 진단 대화(부담감): 며칠 동안 목표 부담감이 낮아지고 빨리 내려간다 */
const calm = (w: World, amount: number) => { myStatus(w).calm = { year: w.year, until: w.dayIndex + SLUMP_FX.days - 1, amount: amount * heard(w, 'manager') } }

export const TOPICS: Record<TopicId, Topic> = {
  'debut.hello': press('아직 모든 것이 새롭습니다. 하나씩 배우겠습니다.', '준비는 끝났습니다. 빨리 보여 드리고 싶습니다.', '좋은 동료들과 함께하게 돼 기쁩니다.',
    { humble: { pop: 1, manager: 1 }, confident: { pop: 3, manager: -1 }, team: { manager: 1, front: 1 } }),
  'debut.strength': press('내세우기보다 훈련으로 증명하겠습니다.', '제 장점은 누구에게도 뒤지지 않는다고 생각합니다.', '팀이 필요로 하는 일을 할 줄 안다는 점입니다.',
    { humble: { manager: 2 }, confident: { pop: 2, media: 2 }, team: { front: 1, media: 1 } }),
  'debut.goal': press('한 단계씩 올라가는 것이 목표입니다.', '올해 안에 빅리그 무대를 밟겠습니다.', '팀이 우승하는 데 보탬이 되겠습니다.',
    { humble: { manager: 1, front: 1 }, confident: { pop: 3, front: 1, manager: -1 }, team: { pop: 1, manager: 1, front: 1 } }),
  'meet.team': {
    role: 'manager', title: '면담', light: false, cool: null,
    // 진로를 바꾸는 일만 거절할 수 있다
    options: (_, chat) => chat.ctx.plan === 'convert' && !chat.ctx.keep && !chat.ctx.confirm ? opts(['accept', '해 보겠습니다', true], ['stay', '지금 자리를 지키겠습니다'])() : opts(['follow', '확인', true])(),
    apply(w, { ctx }, id) {
      if (id === 'stay' && ctx.up) { if (w.me.role) w.me.role.plan = 'play'; return }
      if (id === 'stay') { // 제 자리를 지키는 대신 눈 밖에 난다
        adjustTrust(w, 'manager', N.refused)
        if (w.me.role) w.me.role.plan = 'play'
        const days = Array.from({ length: Math.ceil(MID_REVIEW.stayDays / D.sitEvery) }, (_, i) => until(w, i * D.sitEvery))
        addUsage(w, { sit: days, benched: days })
        return
      }
      adjustTrust(w, 'manager', N.accept)
      if (ctx.change) setGoal(w, ctx.goal as Goal)
      if (!ctx.keep) startPlan(w, ctx.plan as Plan, ctx)
    },
  },
  'usage.bench': {
    role: 'manager', title: '기용', light: false, cool: TALK.cool.usage,
    options: opts(['accept', '알겠습니다. 기회가 오면 바로 뛸 수 있게 준비하고 있겠습니다.', true], ['ask', '한 번만 더 기회를 주십시오. 경기에 나가서 증명해 보이겠습니다.']),
    apply(w, _, id) {
      if (id === 'accept') adjustTrust(w, 'manager', N.accept)
      else if (trustHigh(w, 'manager')) addUsage(w, { start: nextGame(w) })
      else adjustTrust(w, 'manager', N.refused)
    },
  },
  'usage.slot': {
    role: 'manager', title: '기용', light: false, cool: TALK.cool.usage,
    // 벤치에서 처음 보직을 받은 통보는 돌아갈 전 자리가 없다
    options: (_, chat) => chat.ctx.oldSlot || chat.ctx.oldRole
      ? opts(['accept', '맡겨 주세요. 어느 자리에서든 제 몫을 해내겠습니다.', true], ['old', '전 자리가 저한테 더 맞는 것 같습니다. 다시 생각해 주시면 좋겠습니다.'])()
      : opts(['accept', '맡겨 주세요. 어느 자리에서든 제 몫을 해내겠습니다.', true])(),
    apply(w, { ctx }, id) {
      if (id === 'accept') adjustTrust(w, 'manager', N.accept)
      else if (!trustHigh(w, 'manager')) adjustTrust(w, 'manager', N.refused)
      else if (!isPitcher(w, w.me.playerId)) move(w, Number(ctx.oldSlot))
      else addUsage(w, ctx.oldRole === 'SP' ? { start: until(w) } : { pen: until(w) })
    },
  },
  'usage.pen': {
    role: 'manager', title: '보직', light: true, cool: null,
    // 새로 맡은 보직은 확인만 한다. 보직이 바뀐 것은 이전 보직으로 되돌려 달라고 할 수 있다
    options: (_, chat) => chat.ctx.oldRole
      ? opts(['accept', '알겠습니다. 맡은 자리에서 최선을 다하겠습니다.', true], ['old', '전 보직이 더 맞는다고 생각합니다. 다시 생각해 주시면 좋겠습니다.'])()
      : opts(['accept', '알겠습니다. 맡은 자리에서 최선을 다하겠습니다.', true])(),
    apply(w, { ctx }, id) {
      if (id !== 'old') return // 알려 준 것을 받아들이는 것으로는 신뢰가 오르지 않는다
      if (!trustHigh(w, 'manager')) adjustTrust(w, 'manager', N.refused)
      else addUsage(w, { bullpen: { role: ctx.oldRole as PenRole, until: until(w, ASK.role.days) } })
    },
  },
  'form.shortCold': {
    role: 'manager', title: '성적', light: true, cool: TALK.cool.short,
    options: opts(['more', '아닙니다, 더 해 보겠습니다. 훈련을 늘려서 감을 되찾겠습니다.', true], ['rest', '하루만 쉬고 싶습니다. 머리를 비우고 다시 시작하겠습니다.']),
    apply(w, _, id) {
      if (id === 'more') addBoost(w, { rating: 'all', mult: TALK.trainingMult, until: until(w), uses: 1 })
      else { addUsage(w, { sit: [nextGame(w)] }); tire(w, N.restFatigue) }
    },
  },
  // ---- 부진 원인 진단: 가장 큰 원인 하나로만 말한다(slump.ts) ----
  'slump.body': {
    role: 'medical', title: '부진 진단', light: true, cool: null,
    options: opts(['rest', '쉬겠습니다. 몸부터 추스르고 다시 시작하겠습니다.'], ['push', '버티겠습니다. 이 정도는 뛸 수 있습니다.', true]),
    apply(w, _, id) {
      if (id === 'push') addRisk(w, M.fatigue.risk, M.fatigue.days)
      else { addUsage(w, { sit: [nextGame(w)] }); tire(w, N.restFatigue) }
    },
  },
  // ---- 부진 진단의 효과는 바로 오르지 않고 며칠에 걸쳐 난다(mend·calm). 들어준 사람의 신뢰가 높을수록 크다 ----
  'slump.confidence': {
    role: 'coach', title: '부진 진단', light: true, cool: null,
    options: opts(['talk', '면담으로 생각을 정리하겠습니다. 무엇이 잘못됐는지 같이 짚어 주십시오.', true], ['train', '훈련으로 감을 되찾겠습니다. 더 해 보겠습니다.']),
    apply(w, _, id) {
      if (id === 'talk') { mend(w, 'coach', SLUMP_FX.talk); adjustTrust(w, 'coach', N.accept) }
      else { mend(w, 'coach', SLUMP_FX.train); boost(w, 'all') }
    },
  },
  'slump.pressure': {
    role: 'manager', title: '부진 진단', light: true, cool: null,
    options: opts(['relax', '부담을 덜 수 있게 자리를 조정해 주십시오.'], ['own', '맡겨 주십시오. 이겨 내 보이겠습니다.', true]),
    apply(w, _, id) {
      if (id === 'relax') { calm(w, SLUMP_FX.relax); demote(w) }
      else { calm(w, SLUMP_FX.own); adjustTrust(w, 'manager', N.accept) }
    },
  },
  'slump.luck': {
    role: 'coach', title: '부진 진단', light: true, cool: null,
    options: opts(['trust', '결과는 곧 따라올 겁니다. 하던 대로 가겠습니다.', true], ['check', '타구 질을 점검하는 훈련을 더 하겠습니다.']),
    apply(w, _, id) {
      if (id === 'trust') mend(w, 'coach', SLUMP_FX.trust)
      else { mend(w, 'coach', SLUMP_FX.check); boost(w, 'all') }
    },
  },
  'slump.tactic': {
    role: 'manager', title: '부진 진단', light: true, cool: null,
    options: opts(['restore', '원래 자리로 돌려 주십시오. 익숙한 자리에서 해야 합니다.'], ['accept', '맡은 자리에서 해내겠습니다.', true]),
    apply(w, _, id) {
      if (id === 'accept') { mend(w, 'manager', SLUMP_FX.accept); adjustTrust(w, 'manager', N.accept); return }
      if (!trustHigh(w, 'manager')) { adjustTrust(w, 'manager', N.refused); return }
      if (w.me.usage) { delete w.me.usage.order; delete w.me.usage.bullpen }
    },
  },
  'slump.skill': {
    role: 'coach', title: '부진 진단', light: true, cool: null,
    options: w => isPitcher(w, w.me.playerId)
      ? opts(['basics', '약점부터 다시 다지겠습니다.', true], ['pitches', '구종 구성을 점검하겠습니다. 덜 익은 공을 어떻게 할지 정해 주십시오.'])()
      : opts(['basics', '약점부터 다시 다지겠습니다.', true])(),
    apply(w, _, id) {
      if (id === 'pitches') delete w.me.pitchOfferedAt // 다음 점검에서 구종 제안을 바로 받을 수 있다
      else boost(w, weakestRatings(w.players[w.me.playerId])[0])
    },
  },
  'form.shortHot': {
    role: 'manager', title: '성적', light: true, cool: TALK.cool.short,
    options: opts(['team', '팀 덕분입니다. 동료들이 도와준 덕에 좋은 흐름을 탔습니다.', true], ['keep', '감이 좋을 때 계속 내보내 주세요. 지치더라도 이어 가고 싶습니다.']),
    apply(w, _, id) {
      if (id === 'team') adjustTrust(w, 'manager', N.accept)
      else { addUsage(w, { start: until(w, N.keepDays) }); tire(w, N.keepFatigue) }
    },
  },
  'form.longCold': {
    role: 'manager', title: '성적', light: true, cool: TALK.cool.long,
    // 신뢰가 낮으면 버티는 쪽이 더 나빠서 자동 대답은 낮춘다
    options: w => { const high = trustHigh(w, 'manager') || undefined; return opts(['stay', '지금 자리에서 버티겠습니다. 결과로 이겨 내 보이겠습니다.', high],
      ['lower', '역할을 낮춰 다시 시작하겠습니다. 부담을 덜고 처음부터 다시 만들겠습니다.', high ? undefined : true])() },
    apply(w, _, id) {
      if (id === 'lower') { adjustTrust(w, 'manager', N.lower); demote(w); boost(w, 'all') }
      else if (!trustHigh(w, 'manager')) {
        demote(w)
        if (!isPitcher(w, w.me.playerId)) addUsage(w, { sit: [nextGame(w)] })
      }
    },
  },
  'form.longHot': {
    role: 'manager', title: '성적', light: true, cool: TALK.cool.long,
    options: opts(['same', '지금처럼 하겠습니다. 자리는 감독님 판단에 맡기겠습니다.', true], ['ask', '중심 타순(선발 자리)을 맡겨 주세요. 지금이라면 책임질 자신이 있습니다.']),
    apply(w, _, id) {
      if (id === 'same') adjustTrust(w, 'manager', N.accept)
      else if (!trustHigh(w, 'manager')) adjustTrust(w, 'manager', N.refused)
      else if (isPitcher(w, w.me.playerId)) addUsage(w, { start: until(w) })
      else move(w, -N.order)
    },
  },
  'coach.direction': {
    role: 'coach', title: '코칭', light: true, cool: null,
    // 능력이 고르면 팀에 필요한 것도 고른다(ctx.team). 그것이 약점이나 강점과 같으면 선택지를 늘리지 않고 그쪽을 권한다
    options: (_, { ctx }) => {
      const own = !!ctx.team && ctx.team !== ctx.weak && ctx.team !== ctx.strong
      const pick = own ? 'team' : ctx.team === ctx.strong ? 'strong' : 'weak'
      return opts(
        ...(own ? [['team', '팀에 필요한 부분을 채우겠습니다. 동료들이 모자란 것을 제가 맡겠습니다.']] as [string, string][] : []),
        ['weak', '약점을 채우겠습니다. 모자란 부분부터 하나씩 메워 가겠습니다.'],
        ['strong', '강점을 살리겠습니다. 가장 자신 있는 것을 확실한 무기로 만들겠습니다.'],
      )().map(o => (o.id === pick ? { ...o, auto: true as const } : o))
    },
    apply(w, { ctx }, id) { boost(w, ctx[id] as Rating, Number(ctx.days)) },
  },
  'coach.tech': {
    role: 'coach', title: '코칭', light: true, cool: TALK.cool.tech,
    options: opts(['follow', '처방대로 해 보겠습니다. 당장 어색해도 몸에 익을 때까지 해 보겠습니다.', true], ['own', '제 폼을 지키겠습니다. 지금까지 해 온 방식에 아직 확신이 있습니다.']),
    apply(w, { ctx }, id) {
      if (id === 'own') return adjustTrust(w, 'coach', N.ownForm)
      boost(w, ctx.rating as Rating)
      myStatus(w).adaptDays = Math.max(myStatus(w).adaptDays, N.adaptDays)
    },
  },
  'coach.position': {
    role: 'coach', title: '코칭', light: true, cool: TALK.cool.position,
    // 주 포지션을 옮기려고 준비하는 자리는 그만둘 수 없다(그 자리가 앞으로의 본 포지션)
    options: (w, chat) => w.me.posSwitch === chat.ctx.pos
      ? opts(['continue', '계속 연습하겠습니다. 빨리 경기에서 맡을 수 있게 만들겠습니다.', true])()
      : opts(['continue', '계속 연습하겠습니다. 나갈 수 있는 자리를 하나라도 더 늘리고 싶습니다.', true], ['focus', '본 포지션에 집중하겠습니다. 한 자리를 확실히 제 것으로 만들고 싶습니다.'])(),
    apply(w, { ctx }, id) {
      const pos = ctx.pos as FieldPosition, st = myStatus(w)
      if (id === 'continue') boost(w, 'fielding')
      else { st.practice = st.practice.filter(p => p !== pos); st.exp.fielding = (st.exp.fielding ?? 0) + N.fieldingExp }
      w.me.posMark = { ...w.me.posMark, [pos]: w.players[w.me.playerId].posSkill![pos] }
    },
  },
  'media.interview': {
    role: 'media', title: '인터뷰', light: true, cool: TALK.cool.interview,
    // good이 없는 예전 저장의 대화는 호재로 본다
    options: (_, { ctx }) => ctx.good === 0
      ? opts(['own', '오늘 결과는 제 책임입니다. 다시 준비해서 나오겠습니다.'], ['deflect', '한 경기로 판단하지 말아 주십시오. 곧 보여 드리겠습니다.'], ['quiet', '지금은 드릴 말씀이 없습니다.', true])()
      : opts(['team', '동료들이 잘 받쳐 준 덕분입니다. 저는 제 몫을 했을 뿐입니다.'], ['self', '준비한 만큼 나온 결과입니다. 앞으로 더 보여 드리겠습니다.'], ['quiet', '한 경기일 뿐입니다. 다음 경기에 집중하겠습니다.', true])(),
    apply(w, { ctx }, id) {
      // 국제전 인터뷰는 구단 감독의 신뢰를 바꾸지 않는다
      const manager = (d: number) => { if (!ctx.intl) adjustTrust(w, 'manager', d) }
      if (id === 'team') manager(N.accept)
      else if (id === 'self') { addPopularity(w, N.popularity); manager(N.boast) }
      else if (id === 'own') { addPopularity(w, N.ownUpPop); manager(N.accept) }
      else if (id === 'deflect') { addPopularity(w, N.deflectPop); manager(N.deflect) }
    },
  },
  'media.controversy': {
    role: 'media', title: '논란', light: true, cool: TALK.cool.controversy,
    options: opts(['honest', '숨길 생각은 없습니다. 있었던 일을 그대로 말씀드리겠습니다.'], ['cover', '팀 안의 일입니다. 우리끼리 충분히 풀 수 있습니다.'], ['quiet', '지금은 말을 아끼겠습니다. 정리되면 말씀드리겠습니다.', true]),
    apply(w, _, id) {
      if (id === 'honest') { addPopularity(w, N.popularity); adjustTrust(w, 'manager', N.honest); adjustTrust(w, 'coach', N.honest) }
      else if (id === 'cover') adjustTrust(w, 'manager', N.cover)
    },
  },
  'medical.injury': {
    role: 'medical', title: '부상', light: false, cool: null,
    options: opts(['full', '완전히 낫고 돌아오겠습니다. 서두르다가 다시 다치고 싶지는 않습니다.', true], ['rush', '빨리 복귀하겠습니다. 조금 이르더라도 팀에 힘이 되고 싶습니다.']),
    apply(w, _, id) {
      if (id === 'rush') rushReturn(w)
    },
  },
  'medical.rehab': {
    role: 'medical', title: '부상', light: false, cool: null, stop: 'injury',
    options: opts(['slow', '천천히 하겠습니다. 재발하지 않게 순서대로 밟겠습니다.', true], ['hard', '강하게 하겠습니다. 힘들어도 하루라도 앞당기고 싶습니다.']),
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
    role: 'medical', title: '몸 관리', light: true, cool: M.fatigue.cool, skipFast: true,
    options: opts(['rest', '쉬겠습니다. 무리하다가 다치면 더 오래 빠지게 되니까요.'], ['fine', '괜찮습니다. 아직 충분히 뛸 수 있는 상태입니다.', true]),
    apply(w, _, id) {
      if (id === 'fine') addRisk(w, M.fatigue.risk, M.fatigue.days)
      else { addUsage(w, { sit: [nextGame(w)] }); tire(w, N.restFatigue) }
    },
  },
  'medical.wear': {
    role: 'medical', title: '몸 관리', light: true, cool: M.wear.cool, skipFast: true,
    options: opts(['rest', '며칠 쉬겠습니다. 시즌은 길고, 지금 몸을 추스르는 게 맞습니다.'], ['fine', '괜찮습니다. 아직은 버틸 만합니다.', true]),
    apply(w, _, id) {
      if (id === 'fine') return addRisk(w, M.wear.risk, M.wear.days)
      const day = nextGameDay(w)
      addUsage(w, { sit: Array.from({ length: M.wear.sit }, (_, i) => absDay(w, day) + i) })
      easeWear(myStatus(w), M.wear.ease)
    },
  },
  'medical.checkup': {
    role: 'medical', title: '몸 관리', light: true, cool: null,
    options: opts(['same', '지금처럼 하겠습니다. 제 몸은 제가 잘 알고 있습니다.', true], ['program', '관리 프로그램을 받겠습니다. 오래 뛰려면 지금부터 챙겨야죠.']),
    apply(w, _, id) {
      if (id !== 'program') return
      const { train, risk, days } = M.checkup
      addBoost(w, { rating: 'all', mult: train, until: until(w, days) })
      addRisk(w, risk, days)
    },
  },
  'front.notice': {
    role: 'front', title: '통보', light: false, cool: null,
    // 승격 통보에는 따로 답한다. 옛 저장의 통보도 같게 통보 문장으로 가른다
    options: (_, chat) => chat.facts.includes('승격')
      ? opts(['ready', '감사합니다. 올라온 만큼 실력으로 보여 드리겠습니다.', true], ['late', '조금 더 일찍 불러 주셨어도 좋았을 겁니다.'])()
      : opts(['ready', '각오를 다지겠습니다. 결정을 받아들이고 실력으로 다시 보여 드리겠습니다.', true], ['complain', '납득하기 어렵습니다. 왜 이런 결정이 나왔는지 설명해 주십시오.'])(),
    apply(w, _, id) {
      adjustTrust(w, 'front', id === 'ready' ? N.accept : N.refused)
      if (id === 'complain') complainNotice(w)
    },
  },
  'front.review': {
    role: 'front', title: '평가', light: true, cool: null,
    options: opts(['meet', '기대에 부응하겠습니다. 믿어 주신 만큼 성적으로 갚겠습니다.', true], ['better', '더 좋은 대우를 원합니다. 제가 한 만큼은 인정해 주셨으면 합니다.']),
    apply(w, { ctx }, id) {
      if (id === 'meet') return adjustTrust(w, 'front', TALK.review.meet)
      if (!ctx.good) return adjustTrust(w, 'front', TALK.review.better)
      const st = myStatus(w)
      // 연장 요청과 같은 조건. extensionAsked는 쓰지 않는다
      const ok = serviceYears(st) >= ARB_MIN_SERVICE && st.contract && st.contract.yearsLeft <= 2
        && roll(w, 'review.ext', w.dayIndex) < TALK.review.p && openTalk(w, 'extension', w.me.teamId, null)
      addNews(w, ok ? '구단이 연장 협상을 제안했습니다' : '지금은 연장을 논의하기 어렵다고 합니다', 'mine', false, { ...fromRole(w, 'front'), bio: '' })
    },
  },
  'front.trade': {
    role: 'front', title: '이적', light: true, cool: TALK.cool.trade,
    options: opts(['request', '트레이드를 요청합니다. 다른 팀에서 새로 시작하고 싶습니다.'], ['stay', '남겠습니다. 이 팀에서 끝까지 승부를 보고 싶습니다.', true]),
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

/** 프런트 통보에 이의를 제기하면 결정은 그대로고, 감독 신뢰가 깎이고(30일에 한 번), 다음 점검이 앞당겨진다(그 사이 상황이 달라졌는지 규칙이 다시 본다) */
function complainNotice(w: World): void {
  const { managerGap, managerTrust, recheck } = TALK.complain, now = absDay(w), last = w.me.complainAt
  if (last === undefined || now - last >= managerGap) { adjustTrust(w, 'manager', managerTrust); w.me.complainAt = now }
  if (w.phase !== 'season') return
  const next = (Math.floor(w.dayIndex / GM_INTERVAL_DAYS) + 1) * GM_INTERVAL_DAYS, early = w.dayIndex + recheck
  if (early < next && (w.me.recheck === undefined || w.me.recheck <= w.dayIndex)) {
    w.me.recheck = early
    addNews(w, `이의를 제기해 프런트가 ${recheck}일 뒤 다시 점검합니다`, 'mine', false, { ...fromRole(w, 'front'), bio: '' })
  }
}

export function queueChat(world: World, topic: TopicId, facts: string, ctx: Chat['ctx'] = {}): Chat {
  const { role, title } = TOPICS[topic], today = absDay(world)
  npcOf(world, role)
  const chat: Chat = { id: `${today}:${topic}`, topic, role, title, facts, line: null, ctx, club: clubKey(world.me.teamId, world.me.level) }
  world.me.chats = [...(world.me.chats ?? []), chat]
  world.me.cool = { ...world.me.cool, [topic]: today }
  if (topic.startsWith('slump.')) world.me.diagAt = today // 부진 진단 간격을 센다
  return chat
}

/** 대화를 건 클럽을 떠났다(FA 포함). club이 없는 옛 저장의 대화는 그대로 둔다 */
export const chatGone = (world: World, chat: Chat): boolean =>
  !(chat.topic in TOPICS) || // 없앤 주제(coach.style)가 남은 저장
  chat.role !== 'medical' && !chat.ctx?.intl && chat.club !== undefined && (world.me.freeAgent || chat.club !== clubKey(world.me.teamId, world.me.level))

export function answerChat(world: World, chatId: string, optionId: string): void {
  const chat = world.me.chats?.find(c => c.id === chatId)
  if (!chat) throw new Error('없는 대화입니다')
  if (chatGone(world, chat)) { world.me.chats = world.me.chats!.filter(c => c !== chat); return }
  const topic = TOPICS[chat.topic]
  const option = topic.options(world, chat).find(o => o.id === optionId)
  if (!option) throw new Error(`할 수 없는 대답입니다: ${optionId}`)
  capPraise(world, () => topic.apply(world, chat, optionId))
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

/** 타순은 번호 크기가 아니라 옮겨 간 자리의 역할로 나눈다: 1·2번, 중심 3~5번, 그 밖 */
// ctx.key가 없는 옛 저장의 타순 면담용
const slotKey = (from: number, to: number) => to <= 2 ? 'slot.table' : to <= 5 ? 'slot.core' : to > from ? 'slot.down' : 'slot.up'

/** 같은 주제라도 상황이 다르면 다른 틀을 쓴다 */
function lineKey({ topic, ctx }: Chat): string {
  if (topic === 'usage.slot') return ctx.newRole ? (ctx.newRole === 'SP' ? 'slot.start' : 'slot.pen') : String(ctx.key ?? slotKey(Number(ctx.oldSlot), Number(ctx.newSlot)))
  if (topic === 'usage.pen') return ctx.key ? String(ctx.key) : ctx.move ? `pen.${ctx.move}` : topic
  if (topic === 'coach.tech') return ctx.rating ? `tech.${ctx.rating}` : topic
  if (topic === 'media.interview') return ctx.good === 0 ? 'interview.bad' : 'interview.good'
  if (topic === 'front.review') return ctx.good ? 'review.good' : ctx.even ? 'review.even' : 'review.bad'
  return topic
}

/** 정해 둔 대사(line)가 없으면 틀에서 고른다. id 앞의 날짜로 골라 다시 그려도 같다 */
export function chatLine(chat: Chat): string {
  if (chat.line != null) return chat.line
  const list = CHAT_LINES[lineKey(chat)]
  if (!list?.length) return chat.facts || '상황을 확인해 주세요.'
  return list[(Number.parseInt(chat.id, 10) || 0) % list.length]
}
