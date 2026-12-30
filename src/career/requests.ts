import { isPitcher, addNews, clubKey, myStatus, type MyAction, type PenRole, type World } from './world'
import { myPenRole, PEN_NAME, PEN_RANK, penFit, roTo } from './pen'
import { penStreak } from './status'
import { adjustTrust, npcOf, remember, ROLE_KO, type NpcRole } from '../npc/state'
import { REQUEST_LINES } from './request-lines'
import { absDay, benchStreak, roll, startedRecently } from './form'
import { addUsage, nextGameDay, rotationOf } from './lineup'
import { addRisk, delayReturn, hurt, rushReturn } from './medical'
import { findTalk, openTalk } from './negotiation'
import { fromRole } from './news'
import { frontLevel, mgrLevel as levelPerfBonus, mgrMerit as merit } from './perf'
import { marketValue, payrollRoom, salaryOf } from './market'
import { serviceYears } from './roster'
import { ARB_MIN_SERVICE, ASK, TALK } from './rules'
import { tradeFacts } from './front-talks'
import { canTradeMe } from './trade'
import { isFreeAgent } from './my-contract'
import { addBoost, trainedRatings, validateAction } from './training'
import { clamp } from '../util'
import { policyShift } from './policy-effect'
import { opinionsFor, opposedBy, opinionText, type AskKind, type Direction } from './opinions'
import type { Duty } from './authority'
import { streakOf } from './streak'
import { myBatRole } from './batting-order'
import { batTarget } from './bat-role'
import { managerOf } from './staff'

export type RequestId = 'mgr.start' | 'mgr.role' | 'mgr.slot' | 'mgr.rotation' | 'mgr.b2b' | 'mgr.rest' | 'coach.focus' | 'front.trade' | 'front.extend' | 'med.rush' | 'med.delay' | 'med.program'
type FocusKind = Exclude<MyAction['kind'], 'rest'>
export type { PenRole }
/** 요청에 딸린 선택값: 집중 훈련 종류, 타순 방향, 불펜 보직 */
export type Arg = FocusKind | 'up' | 'down' | PenRole
/** why가 null이면 지금 할 수 있다. 할 수 없으면 사람이 읽을 이유 */
export type Ask = { id: RequestId; role: NpcRole; label: string; arg?: Arg; why: string | null; hint?: string }
type AskResult = { id: RequestId; role: NpcRole; label: string; ok: boolean; key: string; effect: string; opinions?: string }

const FOCUS_KO: Record<FocusKind, string> = { batting: '타격', fielding: '수비', conditioning: '컨디셔닝', pitching: '투구', allround: '종합' }
const PEN_KO = PEN_NAME
/** 요청할 수 있는 보직. 오프너는 선발 자리를 대신하는 날에만 쓰여서 고를 수 없다 */
const PEN_ASKABLE: PenRole[] = ['closer', 'setup', 'middle', 'oneout', 'swing', 'long', 'chase', 'mopup']

/** 내 불펜 순위(0이 가장 위)와 지금 보직. 기본 계획이 구위+제구 순으로 정하는 방식을 따른다 */
function penStanding(w: World): { rank: number; role: PenRole } {
  const ids = w.clubs[clubKey(w.me.teamId, w.me.level)] ?? [], rot = new Set(rotationOf(w, ids).map(p => p.id))
  const pool = ids.filter(id => w.players[id].position === 'P' && !rot.has(id) && !w.status[id].injury)
    .sort((a, b) => (w.players[b].pitch!.stuff + w.players[b].pitch!.control) - (w.players[a].pitch!.stuff + w.players[a].pitch!.control))
  const rank = Math.max(0, pool.indexOf(w.me.playerId))
  const set = w.me.usage?.bullpen
  const role: PenRole = set && set.until >= absDay(w) ? set.role : myPenRole(w) ?? (rank === 0 ? 'closer' : rank <= 2 ? 'setup' : pool.length > 3 && rank === pool.length - 1 ? 'long' : 'middle')
  return { rank, role }
}
/** 기용 요청이 권한 표의 어느 업무인지와 방향(더 뛰겠다/덜 뛰겠다). 부진·호조 중이면 그 업무로 바뀐다. 해당 없으면 null */
function dutyOf(w: World, id: RequestId, arg?: Arg): { duty: Duty; dir: Direction; kind: AskKind } | null {
  const form = streakOf(w.status[w.me.playerId])
  const base: Partial<Record<RequestId, [Duty, Direction]>> = {
    'mgr.start': ['start', 'more'], 'mgr.rotation': ['start', 'less'], 'mgr.rest': ['start', 'less'],
    'mgr.slot': ['order', arg === 'down' ? 'less' : 'more'],
    'coach.focus': ['training', 'more'], 'front.trade': ['trade', 'more'], 'front.extend': ['renew', 'more'],
    'mgr.role': ['penRole', arg && PEN_RANK[arg as PenRole] > PEN_RANK[penStanding(w).role] ? 'less' : 'more'],
  }
  const b = base[id]
  if (!b) return null
  const kind: AskKind = id === 'mgr.start' ? 'start' : id === 'mgr.slot' ? 'slot' : id === 'mgr.role' ? 'role' : 'body' // 의견이 무엇을 볼지
  return { duty: id.startsWith('mgr.') && form <= -2 ? 'slumpUse' : id.startsWith('mgr.') && form >= 2 ? 'hotUse' : b[0], dir: b[1], kind }
}
/** 의견들과 구단 방침이 더하는 값. 방침이 영향을 주면 policy에 설명이 붙는다 */
const opinionPlan = (w: World, id: RequestId, arg?: Arg): (ReturnType<typeof opinionsFor> & { policy?: string }) | null => {
  const x = dutyOf(w, id, arg)
  if (!x) return null
  const op = opinionsFor(w, x.duty, x.dir, arg, x.kind), pol = policyShift(w, id, x.dir)
  return { ...op, delta: op.delta + pol.shift, ...(pol.text && { policy: pol.text }) }
}
const opinionLine = (op: NonNullable<ReturnType<typeof opinionPlan>>): string => [op.opinions.length ? opinionText(op.opinions) : '', op.policy ?? ''].filter(Boolean).join(' · ')

const N = TALK.answer, M = TALK.medical
const T = (w: World, role: NpcRole) => npcOf(w, role).trust
const me = (w: World) => w.players[w.me.playerId]
const inSeason = (w: World) => w.phase === 'season' || w.phase === 'postseason'
/** 지금 클럽에서 다치지 않은 다른 야수 */
const otherHitters = (w: World) => (w.clubs[clubKey(w.me.teamId, w.me.level)] ?? []).filter(id => id !== w.me.playerId && !isPitcher(w, id) && !w.status[id].injury && w.status[id].il === null)
/** 같은 자리의 가장 나은 경쟁자가 나보다 앞선 만큼(능력치+성적). 내가 낫거나 경쟁자가 없으면 0 */
const rivalGap = (w: World) => Math.max(0, ...otherHitters(w).filter(id => w.players[id].position === me(w).position).map(id => merit(w, id) - merit(w, w.me.playerId)))
/** 투수가 지금 선발 로테이션에 있는지 */
const inRotation = (w: World) => rotationOf(w, w.clubs[clubKey(w.me.teamId, w.me.level)] ?? []).some(p => p.id === w.me.playerId)

type Def = {
  role: NpcRole; label: string; cool: [number, number]; penalty: number
  lines?: RequestId // 대사 템플릿을 빌려 쓸 요청
  /** 이 선수에게 해당하는 요청인지(타자·선발·불펜에 따라 다르다) */
  applies(w: World): boolean
  /** 고를 값이 있는 요청의 선택지(훈련 종류, 타순 방향, 보직). 없으면 요청 하나 */
  options?(w: World): { arg: Arg; label: string }[]
  /** 할 수 없는 이유. 지금 할 수 있으면 null */
  why(w: World, arg?: Arg): string | null
  /** 수락 확률과 이유, 효과 */
  decide(w: World, arg?: Arg): { p: number; yes: string; no: string }
  apply(w: World, arg?: Arg): string | null   // 효과 문구. null이면 적용 실패(거절로 바꾼다)
}

const DEFS: Record<RequestId, Def> = {
  'mgr.start': {
    role: 'manager', label: '선발 기회를 주세요', cool: ASK.start.cool as [number, number], penalty: ASK.start.penalty, applies: w => !isPitcher(w, w.me.playerId),
    why(w) {
      if (!inSeason(w)) return '시즌 중에만 할 수 있습니다'
      if ((w.me.usage?.start ?? -1) >= absDay(w)) return '이미 선발이 보장돼 있습니다'
      if (benchStreak(w) < 1 && startedRecently(w, 5) >= 4) return '이미 주전으로 뛰고 있습니다'
      return null
    },
    decide(w) {
      const t = T(w, 'manager'), perf = levelPerfBonus(w, w.me.playerId)
      const gap = rivalGap(w)
      return { p: t < 20 ? 0 : clamp(0.2 + (t - 50) / 160 + perf * 0.12 - Math.min(gap, 10) * 0.03, 0.03, 0.9), yes: perf >= 1 ? 'form' : t >= 60 ? 'trust' : 'chance', no: t < 35 ? 'lowTrust' : perf <= -1 ? 'slump' : gap > 0 ? 'depth' : 'wait' }
    },
    apply(w) { addUsage(w, { start: absDay(w) + ASK.start.days }); return `${ASK.start.days}일 동안 선발이 보장됩니다` },
  },
  'mgr.slot': {
    role: 'manager', label: '타순을 변경해 주세요', cool: ASK.slot.cool as [number, number], penalty: ASK.slot.penalty, applies: w => !isPitcher(w, w.me.playerId),
    why(w) {
      if (!inSeason(w)) return '시즌 중에만 할 수 있습니다'
      if (w.me.usage?.order && w.me.usage.order.until >= absDay(w)) return '이미 타순을 바꾸기로 했습니다'
      return null
    },
    options: w => ([{ arg: 'up', label: '타순을 올려 주세요' }, { arg: 'down', label: '타순을 내려 주세요' }] as const)
      .filter(o => batTarget(myBatRole(w), o.arg, managerOf(w, w.me.teamId).style.order) !== null),
    decide(w, arg) {
      const t = T(w, 'manager'), perf = levelPerfBonus(w, w.me.playerId)
      if (arg === 'down') return { p: 0.85, yes: 'down', no: 'down' } // 부담을 덜겠다는 요청은 대체로 받아 준다
      const better = otherHitters(w).filter(id => merit(w, id) > merit(w, w.me.playerId)).length // 앞 타순을 다투는 상대
      return { p: t < 20 ? 0 : clamp(0.1 + (t - 50) / 150 + perf * 0.15 - Math.min(better, 8) * 0.03, 0.03, 0.85), yes: perf >= 1 ? 'form' : 'trust', no: t < 35 ? 'lowTrust' : perf <= -1 ? 'slump' : better >= 3 ? 'depth' : 'wait' }
    },
    apply(w, arg) {
      const to = batTarget(myBatRole(w), arg === 'down' ? 'down' : 'up', managerOf(w, w.me.teamId).style.order)
      if (to === null) return null
      addUsage(w, { order: { to, until: absDay(w) + TALK.effectDays } })
      return `${TALK.effectDays}일 동안 타순이 ${arg === 'down' ? '내려갑니다' : '올라갑니다'}`
    },
  },
  'mgr.role': {
    role: 'manager', label: '보직을 변경해 주세요', cool: ASK.role.cool as [number, number], penalty: ASK.role.penalty, applies: w => isPitcher(w, w.me.playerId) && !inRotation(w),
    options: w => { const cur = penStanding(w).role; return PEN_ASKABLE.filter(r => r !== cur).map(r => ({ arg: r, label: `${roTo(r)} 옮겨 주세요` })) },
    why(w) {
      if (!inSeason(w)) return '시즌 중에만 할 수 있습니다'
      return null
    },
    decide(w, arg) {
      const t = T(w, 'manager'), perf = levelPerfBonus(w, w.me.playerId), { role } = penStanding(w), want = arg as PenRole
      if (PEN_RANK[want] > PEN_RANK[role]) return { p: 0.8, yes: 'down', no: 'depth' } // 덜 중요한 자리로 옮기는 요청은 대체로 받아 준다
      // 그 보직에 어울리는 정도(주간 배정과 같은 점수)가 너무 낮으면 맡기지 않는다
      const { rank, size } = penFit(w, want)
      const gate = want === 'closer' ? rank <= 2 : want === 'setup' ? rank <= 4 : ['oneout', 'swing', 'long', 'chase'].includes(want) ? rank <= Math.ceil(size / 2) : true
      return { p: !gate || t < 20 ? 0 : clamp(0.2 + (t - 50) / 160 + perf * 0.12, 0.03, 0.9), yes: perf >= 1 ? 'form' : t >= 60 ? 'trust' : 'chance',
        no: !gate ? 'depth' : t < 35 ? 'lowTrust' : perf <= -1 ? 'slump' : 'depth' }
    },
    apply(w, arg) { addUsage(w, { bullpen: { role: arg as PenRole, until: absDay(w) + ASK.role.days } }); return `${ASK.role.days}일 동안 ${PEN_KO[arg as PenRole]} 보직을 맡습니다` },
  },
  'mgr.rotation': {
    role: 'manager', label: '로테이션을 변경해 주세요', cool: ASK.rest.cool as [number, number], penalty: ASK.rest.penalty, applies: w => isPitcher(w, w.me.playerId) && inRotation(w),
    why(w) {
      if (!inSeason(w)) return '시즌 중에만 할 수 있습니다'
      const next = absDay(w, nextGameDay(w))
      if (w.me.usage?.sit?.some(d => d >= next)) return '이미 다음 등판을 거르기로 했습니다'
      return null
    },
    decide: w => { const d = DEFS['mgr.rest'].decide(w); return d },
    apply(w) {
      const first = nextGameDay(w)
      addUsage(w, { sit: Array.from({ length: ASK.rotation.games }, (_, i) => absDay(w, first + i)) })
      myStatus(w).fatigue = clamp(myStatus(w).fatigue + N.restFatigue, 0, 100)
      return '다음 등판을 한 번 거릅니다'
    },
  },
  'mgr.b2b': {
    role: 'manager', label: '연투에 대비하겠습니다', cool: ASK.b2b.cool as [number, number], penalty: ASK.b2b.penalty, applies: w => isPitcher(w, w.me.playerId) && !inRotation(w),
    why(w) {
      if (!inSeason(w)) return '시즌 중에만 할 수 있습니다'
      const day = nextGameDay(w)
      if (w.me.usage?.b2b === absDay(w, day)) return '다음 경기는 이미 연투에 대비하고 있습니다'
      const streak = penStreak(myStatus(w), day)
      if (streak === 0) return '다음 경기 전날 던지지 않아 연투가 아닙니다' // 대비할 연투가 없다(이어 던진 일수가 0이면 효과도 없다)
      if (streak >= ASK.b2b.max) return `이미 ${ASK.b2b.max}연투를 했습니다. 하루는 쉬어야 합니다`
      return null
    },
    decide(w) {
      const t = T(w, 'manager'), f = myStatus(w).fatigue
      return { p: clamp(0.55 + (t - 50) / 160 - Math.max(0, f - 60) / 150, 0.1, 0.9), yes: t >= 60 ? 'trust' : 'ok', no: f >= 70 ? 'tired' : t < 40 ? 'lowTrust' : 'need' }
    },
    apply(w) {
      const day = nextGameDay(w)
      addUsage(w, { b2b: absDay(w, day) })
      addRisk(w, ASK.b2b.risk, day - w.dayIndex + 1) // 연투를 받아 낸 만큼 그 경기의 몸 부담이 오른다
      return '다음 경기는 연투로 내보내기 쉬워집니다(부상 위험이 조금 오릅니다)'
    },
  },
  'mgr.rest': {
    role: 'manager', label: '하루 쉬게 해 주세요', cool: ASK.rest.cool as [number, number], penalty: ASK.rest.penalty, applies: () => true,
    why(w) {
      if (!inSeason(w)) return '시즌 중에만 할 수 있습니다'
      if (w.me.usage?.sit?.includes(absDay(w, nextGameDay(w)))) return '이미 다음 경기를 쉬기로 했습니다'
      return null
    },
    decide(w) {
      const t = T(w, 'manager'), perf = levelPerfBonus(w, w.me.playerId), f = myStatus(w).fatigue
      return { p: clamp(0.4 + (t - 50) / 200 + f / 250 - perf * 0.1, 0.1, 0.9), yes: f >= 60 ? 'tired' : t >= 60 ? 'trust' : 'ok', no: perf >= 1 ? 'hot' : t < 40 ? 'lowTrust' : 'need' }
    },
    apply(w) {
      addUsage(w, { sit: [absDay(w, nextGameDay(w))] })
      myStatus(w).fatigue = clamp(myStatus(w).fatigue + N.restFatigue, 0, 100)
      return '다음 경기를 쉽니다'
    },
  },
  'coach.focus': {
    role: 'coach', label: '집중 훈련', cool: ASK.focus.cool as [number, number], penalty: ASK.focus.penalty, applies: () => true,
    options: w => FOCUS.filter(k => validateAction(w, { kind: k }) === null).map(k => ({ arg: k, label: `${FOCUS_KO[k]} 집중 훈련을 하고 싶습니다` })),
    why(w, arg) {
      const kind = arg as FocusKind | undefined
      if (!kind) return '훈련을 고르세요'
      const bad = validateAction(w, { kind })
      if (bad) return bad
      const today = absDay(w), isP = me(w).position === 'P'
      const on = (w.me.boosts ?? []).some(b => b.until >= today && b.uses !== 0 && b.mult > 1 && trainedRatings(isP, kind).includes(b.rating as never))
      return on ? '이미 그 훈련에 배율이 붙어 있습니다' : null
    },
    decide(w) { const t = T(w, 'coach'); return { p: clamp(0.45 + (t - 50) / 120, 0.1, 0.92), yes: t >= 60 ? 'trust' : 'plan', no: t < 40 ? 'lowTrust' : 'plan' } },
    apply(w, arg) {
      const kind = arg as FocusKind
      for (const rating of trainedRatings(me(w).position === 'P', kind)) addBoost(w, { rating, mult: TALK.trainingMult, until: absDay(w) + ASK.focus.days })
      return `${FOCUS_KO[kind]} 훈련에 ${ASK.focus.days}일 동안 배율이 붙습니다`
    },
  },
  'front.trade': {
    role: 'front', label: '트레이드를 요청드립니다', cool: ASK.trade.cool as [number, number], penalty: ASK.trade.penalty, applies: () => true,
    why(w) {
      const req = w.me.tradeRequest
      if (req && req.until >= absDay(w)) return `이적 요청 중 · 남은 ${req.until - absDay(w)}일`
      if (!canTradeMe(w)) return '지금은 트레이드를 할 수 없습니다(기간 밖이거나 부상 중)'
      return null
    },
    decide(w) {
      const t = T(w, 'front')
      return { p: tradeFacts(w) ? clamp(0.5 + (t - 50) / 150, 0.3, 0.85) : 0, yes: 'ok', no: tradeFacts(w) ? 'declined' : 'noReason' }
    },
    apply(w) {
      w.me.tradeRequest = { club: clubKey(w.me.teamId, w.me.level), until: absDay(w) + TALK.trade.days }
      adjustTrust(w, 'front', TALK.trade.front)
      adjustTrust(w, 'manager', TALK.trade.manager)
      return `${TALK.trade.days}일 동안 이적을 알아봅니다. 성사되지 않을 수 있습니다`
    },
  },
  'front.extend': {
    role: 'front', label: '연장 계약을 문의드립니다', cool: ASK.extend.cool as [number, number], penalty: ASK.extend.penalty, applies: () => true,
    why(w) {
      if (isFreeAgent(w) || w.me.retired) return '소속 팀이 없습니다'
      const c = myStatus(w).contract
      if (!c || serviceYears(myStatus(w)) < ARB_MIN_SERVICE || c.yearsLeft > 2) return `서비스 타임 ${ARB_MIN_SERVICE}년 이상, 남은 계약 2년 이하일 때 할 수 있습니다`
      const s = findTalk(w, w.me.teamId)?.state
      if (s === 'open' || s === 'final') return '이미 협상 중입니다'
      return null
    },
    decide(w) {
      const t = T(w, 'front'), perf = frontLevel(w, w.me.playerId)
      // 연장은 몸값이 오르는 계약이라 그만큼의 예산 여유를 본다. 나이가 많으면 덜 내민다
      const short = payrollRoom(w, w.me.teamId) < Math.max(0, marketValue(w, w.me.playerId) - salaryOf(w, w.me.playerId))
      const over = Math.max(0, me(w).age - 32)
      return { p: clamp(TALK.review.p + (t - 50) / 200 + perf * 0.1 - (short ? 0.3 : 0) - over * 0.05, 0.1, 0.9), yes: perf >= 1 ? 'perf' : 'trust', no: perf <= -1 ? 'perf' : t < 40 ? 'lowTrust' : short ? 'budget' : over ? 'age' : 'closed' }
    },
    apply(w) {
      if (!openTalk(w, 'extension', w.me.teamId, null)) return null
      addNews(w, '구단이 연장 협상을 제안했습니다', 'mine', false, { ...fromRole(w, 'front'), bio: '' })
      return '구단이 연장 협상을 제안했습니다'
    },
  },
  'med.rush': {
    role: 'medical', label: '복귀를 앞당겨 주세요', cool: [0, 3], penalty: ASK.rush.penalty, applies: () => true,
    why(w) {
      const h = hurt(w)
      if (!h) return '부상 중에만 할 수 있습니다'
      if (h.care.rushed || h.care.delayed) return '이미 복귀 일정을 조정했습니다'
      return null
    },
    decide(w) {
      // 메디컬에는 신뢰도가 없다: 부상 정도만 본다
      const sev = hurt(w)!.injury.spec.severity
      return { p: { minor: 0.9, moderate: 0.6, major: 0.25 }[sev], yes: sev === 'minor' ? 'safe' : 'trust', no: 'severe' }
    },
    apply(w) { return rushReturn(w) ? `복귀가 앞당겨졌습니다. 남은 일수 ${hurt(w)!.injury.daysLeft}일` : null },
  },
  'med.delay': {
    role: 'medical', label: '복귀를 미뤄 주세요', cool: [0, 3], penalty: 0, applies: () => true,
    why(w) {
      const h = hurt(w)
      if (!h) return '부상 중에만 할 수 있습니다'
      if (h.care.rushed || h.care.delayed) return '이미 복귀 일정을 조정했습니다'
      if (h.injury.daysLeft >= h.injury.spec.maxDays) return '더 미룰 수 없습니다'
      return null
    },
    decide() { return { p: 0.85, yes: 'ok', no: 'need' } },
    apply(w) { return delayReturn(w) ? `복귀가 미뤄졌습니다. 남은 일수 ${hurt(w)!.injury.daysLeft}일` : null },
  },
  'med.program': {
    role: 'medical', label: '관리 프로그램을 받고 싶습니다', cool: ASK.program.cool as [number, number], penalty: ASK.program.penalty, applies: () => true,
    why(w) { return myStatus(w).injury ? '부상 중에는 할 수 없습니다' : null },
    decide(w) { return { p: 0.8, yes: myStatus(w).fatigue >= 60 ? 'tired' : 'ok', no: 'busy' } },
    apply(w) {
      const { train, risk, days } = M.checkup
      addBoost(w, { rating: 'all', mult: train, until: absDay(w) + days })
      addRisk(w, risk, days)
      return `${days}일 동안 관리 프로그램을 받습니다`
    },
  },
}

const ORDER: RequestId[] = ['mgr.start', 'mgr.role', 'mgr.slot', 'mgr.rotation', 'mgr.b2b', 'mgr.rest', 'coach.focus', 'front.trade', 'front.extend', 'med.rush', 'med.delay', 'med.program']
const FOCUS: FocusKind[] = ['batting', 'fielding', 'conditioning', 'pitching', 'allround']

/** 다시 할 수 있기까지 남은 일수. 0이면 지금 가능 */
const waitDays = (w: World, key: string): number => Math.max(0, (w.me.askUntil?.[key] ?? 0) - absDay(w))
const keyOf = (id: RequestId, arg?: Arg) => arg ? `${id}.${arg}` : id

function whyNot(w: World, id: RequestId, arg?: Arg): string | null {
  if (w.me.retired) return '은퇴했습니다'
  if (!DEFS[id].applies(w)) return '이 선수에게는 해당하지 않는 요청입니다'
  if (w.me.freeAgent && DEFS[id].role !== 'medical') return '소속 팀이 없습니다'
  const wait = waitDays(w, keyOf(id, arg))
  return DEFS[id].why(w, arg) ?? (wait > 0 ? `${wait}일 뒤에 다시 할 수 있습니다` : null)
}

/** 이 역할에게 할 수 있는 요청 목록(지금 못 하는 것도 이유와 함께). 집중 훈련은 훈련 종류별로 하나씩 */
export function asksFor(world: World, role: NpcRole): Ask[] {
  // 더블헤더 두 경기 사이에는 요청하지 않는다(그날 라인업은 아침에 두 경기 몫을 다 정했다)
  const between = world.agenda?.stage === 'between' ? '더블헤더 두 경기 사이에는 요청할 수 없습니다' : undefined
  return ORDER.filter(id => DEFS[id].role === role && DEFS[id].applies(world)).flatMap((id): Ask[] => {
    const d = DEFS[id]
    const hint = (arg?: Arg) => { const op = opinionPlan(world, id, arg); return op && (op.opinions.length || op.policy) ? { hint: opinionLine(op) } : {} }
    if (!d.options) return [{ id, role, label: d.label, why: between ?? whyNot(world, id), ...hint() }]
    return d.options(world).map(o => ({ id, role, label: o.label, arg: o.arg, why: between ?? whyNot(world, id, o.arg), ...hint(o.arg) }))
  })
}

/** 요청하지 않고 수락 확률만 본다: 기본 확률, 의견이 더한 값, 최종 확률. 측정과 시험용 */
export function previewAsk(world: World, id: RequestId, arg?: Arg): { base: number; delta: number; p: number; opinions: ReturnType<typeof opinionsFor>['opinions'] } {
  const base = DEFS[id].decide(world, arg).p, op = opinionPlan(world, id, arg)
  return { base, delta: op && base > 0 ? clamp(base + op.delta, 0.03, 0.95) - base : 0, p: op && base > 0 ? clamp(base + op.delta, 0.03, 0.95) : base, opinions: op?.opinions ?? [] }
}

/** 요청한다. 할 수 없으면 던진다(화면은 asksFor의 why를 먼저 본다) */
export function ask(world: World, id: RequestId, arg?: Arg): AskResult {
  const why = whyNot(world, id, arg)
  if (why) throw new Error(why)
  const d = DEFS[id], { p: base, yes, no } = d.decide(world, arg)
  const op = opinionPlan(world, id, arg)
  const p = op && base > 0 ? clamp(base + op.delta, 0.03, 0.95) : base // 신뢰가 너무 낮은 것 같은 하드 조건(확률 0)은 의견으로 뒤집지 못한다
  let ok = roll(world, `ask.${id}`, world.dayIndex) < p, reason = ok ? yes : no, effect: string | null = null
  if (ok) { effect = d.apply(world, arg); if (effect === null) { ok = false; reason = no } }
  if (!ok) adjustTrust(world, d.role, d.penalty)
  const opposed = op ? opposedBy(op.opinions, d.role) : []   // 신뢰 전이: 의견이 갈린 요청에서 반대한 사람은 내가 반대편을 들었다고 느낀다
  for (const role of opposed) adjustTrust(world, role, -1)
  world.me.askUntil = { ...world.me.askUntil, [keyOf(id, arg)]: absDay(world) + d.cool[ok ? 0 : 1] }
  const label = arg ? d.options?.(world).find(o => o.arg === arg)?.label ?? d.label : d.label
  remember(world, d.role, `요청: ${label} → ${ok ? '수락' : '거절'}`)
  addNews(world, `${ROLE_KO[d.role]}에게 요청: ${label} → ${ok ? '수락' : '거절'}`)
  return { id, role: d.role, label, ok, key: `${d.lines ?? id}.${ok ? 'yes' : 'no'}.${reason}`, effect: ok ? effect! : d.penalty && d.role !== 'medical' ? `${ROLE_KO[d.role]} 신뢰 하락` : '', ...(op && (op.opinions.length || op.policy) && { opinions: opinionLine(op) + (opposed.length ? ` · 반대한 ${opposed.map(r => ROLE_KO[r]).join('·')} 신뢰 하락` : '') }) } // 신뢰도는 숫자로 보이지 않는다
}

/** 이 결과에 쓸 수 있는 대답 후보(따뜻한 말투부터) */
export const linesOf = (r: AskResult): string[] => REQUEST_LINES[r.key]

/** LLM 없이 고른다: 신뢰가 높을수록 앞쪽(따뜻한 말투). 같은 날 같은 결과면 같은 문장 */
export function ruleLine(world: World, r: AskResult): string {
  const list = linesOf(r), t = r.role === 'medical' ? 50 : npcOf(world, r.role).trust // 메디컬은 신뢰도가 없어 늘 같은 말투 폭
  const jitter = (roll(world, `ask.line.${r.key}`, world.dayIndex) - 0.5) * 2
  return list[clamp(Math.round((1 - t / 100) * (list.length - 1) + jitter), 0, list.length - 1)]
}
