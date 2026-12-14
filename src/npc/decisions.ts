import { lines, ruleDecisions, type Decisions } from '../career/decisions'
import { counterAt } from '../career/negotiation'
import { weakestRatings } from '../career/training'
import type { World } from '../career/world'
import type { Router } from '../llm/route'
import { statSheet } from '../career/perf'
import { buildRequest, playerBrief } from './prompts'
import { coachSchema, frontSchema, lineupSchema, mediaSchema, medicalSchema, negotiationSchema, parseCoach, parseFront, parseLineup, parseMedia, parseMedical, parseNegotiation, parsePosition, positionSchema, parseReview, reviewSchema } from './schemas'
import { PLAN_NAME, ROLE_NAME } from '../career/role'

/** LLM 결정을 시도하고, 못 쓰면(담당 없음·실패·검증 탈락) 규칙 결정을 쓴다. 정보를 전하는 대사는 LLM이 고른 값으로 틀을 채우고, 타순 대사만 LLM에게 받는다. */
/** 선발을 정하는 AI에게는 선수마다 핵심 지표만 붙인다(전부 보내면 너무 길다) */
const CORE = ['OPS', 'wRC+', 'HR', 'SB', 'ERA', 'FIP', 'K%', 'BB%']
function withStats<T extends Record<string, unknown>>(world: World, state: T): T {
  const core = (p: { id: string }) => ({ ...p, stats: Object.fromEntries(Object.entries(statSheet(world, p.id)).filter(([k]) => CORE.includes(k))) })
  const out: Record<string, unknown> = { ...state }
  for (const key of ['order', 'bench', 'starters', 'relievers']) if (Array.isArray(out[key])) out[key] = (out[key] as { id: string }[]).map(p => (world.players[p.id] ? core(p) : p))
  return out as T
}

export function createNpcDecisions(world: World, router: Router, o: { fast?: boolean } = {}): Decisions {
  const fast = o.fast
  const withLine = <T extends { line: string }>(r: T | null, rule: { line: string }, fallback: T): T =>
    r === null ? fallback : { ...r, line: r.line || rule.line }
  return {
    async negotiate(ctx) {
      const rule = await ruleDecisions.negotiate(ctx)
      const { teamId, kind, round, demand, cap, trust } = ctx
      const r = await router.ask('front', buildRequest(world, 'front', { kind, round, demand, cap, trust, stats: statSheet(world, world.me.playerId) }, '선수의 요구(demand)를 cap을 넘지 않게 수락(accept) 또는 역제안(counter)하세요. salaryK는 연봉(천 달러 단위)입니다. ', negotiationSchema, teamId), parseNegotiation, { fast })
      if (!r) return rule
      // 한도 밖 답은 negotiation.ts가 숫자를 잘라내 대사와 어긋나므로 통째로 버린다.
      const within = (t: { salaryK: number; years: number }) => t.salaryK <= cap.salaryK && t.years <= cap.years
      const valid = r.action === 'accept' ? within(demand) : within(r) && r.salaryK >= counterAt(cap, round).salaryK
      if (!valid) return rule
      return { ...r, line: lines.negotiate(r.action, r) }
    },
    agentView: ruleDecisions.agentView, // 고를 값이 없다
    async medical(ctx) {
      const rule = await ruleDecisions.medical(ctx)
      const s = ctx.injury
      const r = await router.ask('medical', buildRequest(world, 'medical', { injury: s, fatigue: ctx.fatigue }, `회복 일수를 ${s.minDays}~${s.maxDays}일 안에서 정하세요.`, medicalSchema(s)), parseMedical(s), { fast })
      return r ? { ...r, line: lines.medical(ctx.injury.name, r.recoveryDays, ctx.day) } : rule
    },
    async coachAdvice(ctx) {
      const rule = await ruleDecisions.coachAdvice(ctx)
      const ratings = weakestRatings(ctx.player)
      const r = await router.ask('coach', buildRequest(world, 'coach', { player: playerBrief(ctx.player), stats: statSheet(world, ctx.player.id), weakest: ctx.weakest }, '훈련 보너스를 붙일 능력치를 하나 고르세요.', coachSchema(ratings)), parseCoach(ratings), { fast })
      return r ? { ...r, line: lines.coach(r.rating) } : rule
    },
    async front(ctx) {
      const rule = await ruleDecisions.front(ctx)
      const r = await router.ask('front', buildRequest(world, 'front', { player: playerBrief(ctx.player), stats: statSheet(world, ctx.player.id), level: ctx.level, perfBonus: ctx.perfBonus, age: ctx.age, canTrade: ctx.canTrade }, `이 선수를 승격, 강등, 유지${ctx.canTrade ? ', 트레이드(trade)' : ''} 중 어떻게 할지 정하세요. 트레이드 가능 여부: ${ctx.canTrade ? '가능' : '불가'}.`, frontSchema), parseFront(ctx.level, ctx.canTrade), { fast })
      // 규칙이 정한 방향과 반대(승격↔강등)로 가는 LLM 답은 쓰지 않는다. 이름 등으로 승격을 유도하지 못하게 규칙을 한계로 둔다.
      if (r && ((r.move === 'promote' && rule.move === 'demote') || (r.move === 'demote' && rule.move === 'promote'))) return rule
      return r ? { ...r, line: lines.front(r.move, ctx.day) } : rule
    },
    async positionAdvice(ctx) {
      const rule = await ruleDecisions.positionAdvice(ctx)
      if (!ctx.candidates.length) return rule
      const cands = ctx.candidates.map((c, i) => ({ index: i, ...c }))
      const r = await router.ask('manager', buildRequest(world, 'manager', { player: playerBrief(ctx.player), candidates: cands }, '후보 중 하나를 권하거나(index) 권하지 않으면 -1을 고르세요.', positionSchema(cands.length)), parsePosition(ctx.candidates), { fast })
      return r ? { ...r, line: r.pick ? lines.position(r.pick) : '' } : rule
    },
    async review(ctx) {
      const rule = await ruleDecisions.review(ctx)
      const named = (v: typeof ctx.now) => ({ role: ROLE_NAME[v.role], plan: PLAN_NAME[v.plan] })
      const r = await router.ask('manager', buildRequest(world, 'manager', { player: playerBrief(ctx.player), stats: statSheet(world, ctx.player.id), now: named(ctx.now), proposed: named(ctx.next), why: rule.line },
        '시즌 중 면담입니다. 선수의 기용 방침·육성 계획을 제안(proposed)대로 바꿀지(change) 정하고, 바꾼다면 선수에게 할 말을 한두 문장(line)으로 쓰세요.', reviewSchema), parseReview, { fast })
      return withLine(r, rule, rule)
    },
    async lineup(ctx) {
      const rule = await ruleDecisions.lineup(ctx)
      if (ctx.order.length !== 9) return rule
      const { npcTeam, ...state } = ctx
      const r = await router.ask('manager', buildRequest(world, 'manager', withStats(world, state), '오늘 선발 타순(1~9번, id)을 정하세요. 필요하면 벤치 선수로 교체(swaps, canPlay 포지션만)하고, 선발 투수와 작전 계획(plan)도 정하세요. 불펜·대타·대주자·대수비는 목록에 있는 id만 쓰세요. 대타·대주자·대수비 목록은 교체(swaps) 뒤의 벤치에서 고르고, 마무리는 필승조(setupIds)와 롱릴리프(longReliefIds)에 중복해서 넣지 마세요.', lineupSchema(ctx), npcTeam), parseLineup(ctx), { fast })
      return withLine(r, rule, rule)
    },
    async media(ctx) {
      const rule = await ruleDecisions.media(ctx)
      const r = await router.ask('media', buildRequest(world, 'media', { tone: ctx.tone, summary: ctx.summary, season: statSheet(world, world.me.playerId) }, `이 경기 기록에 대한 인기도 변화를 정하세요. ${ctx.tone === 'bad' ? '부진이므로 -5~0' : '활약이므로 0~5'} 사이 정수입니다.`, mediaSchema(ctx.tone)), parseMedia(ctx.tone), { fast })
      return r ? { ...rule, popularityDelta: r.popularityDelta } : rule
    },
  }
}
