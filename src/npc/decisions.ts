import { ruleDecisions, type Decisions } from '../career/decisions'
import { counterAt } from '../career/negotiation'
import { weakestRatings } from '../career/training'
import type { World } from '../career/world'
import type { Router } from '../llm/route'
import { buildRequest, playerBrief } from './prompts'
import { agentSchema, coachSchema, frontSchema, lineupSchema, mediaSchema, medicalSchema, negotiationSchema, talkSchema, parseAgent, parseCoach, parseFront, parseLineup, parseMedia, parseMedical, parseNegotiation, parsePosition, parseTalk, positionSchema } from './schemas'

/** LLM 결정을 시도하고, 못 쓰면(담당 없음·실패·검증 탈락) 규칙 결정을 쓴다. 대사만 못 쓰면 규칙 대사로 바꾼다. */
export function createNpcDecisions(world: World, router: Router, o: { fast?: boolean } = {}): Decisions {
  const fast = o.fast
  const withLine = <T extends { line: string }>(r: T | null, rule: { line: string }, fallback: T): T =>
    r === null ? fallback : { ...r, line: r.line || rule.line }
  return {
    async negotiate(ctx) {
      const rule = await ruleDecisions.negotiate(ctx)
      const { teamId, kind, round, demand, cap, trust } = ctx
      const r = await router.ask('front', buildRequest(world, 'front', { kind, round, demand, cap, trust }, '선수의 요구(demand)를 cap을 넘지 않게 수락(accept) 또는 역제안(counter)하세요. salaryK는 연봉(천 달러 단위)입니다. 대사에 cap은 말하지 마세요.', negotiationSchema, teamId), parseNegotiation, { fast })
      if (!r) return rule
      // 한도 밖 답은 negotiation.ts가 숫자를 잘라내 대사와 어긋나므로 통째로 버린다.
      const within = (t: { salaryK: number; years: number }) => t.salaryK <= cap.salaryK && t.years <= cap.years
      const valid = r.action === 'accept' ? within(demand) : within(r) && r.salaryK >= counterAt(cap, round).salaryK
      if (!valid) return rule
      // 규칙 대사에는 규칙의 숫자가 들어 있어서 빈 대사 대신 쓸 수 없다.
      return { ...r, line: r.line || (r.action === 'accept' ? '좋습니다. 그 조건으로 합시다.' : `저희는 ${r.years}년, 연 ${Math.round(r.salaryK / 10)}만 달러를 제안합니다.`) }
    },
    async agentView(ctx) {
      const rule = await ruleDecisions.agentView(ctx)
      const r = await router.ask('agent', buildRequest(world, 'agent', { lo: ctx.lo, hi: ctx.hi }, '선수에게 시장 평가를 한 문장으로 알려 주세요. lo~hi는 예상 연봉 범위(천 달러 단위)입니다.', agentSchema), parseAgent, { fast })
      return r ?? rule
    },
    async talk(ctx) {
      const rule = await ruleDecisions.talk(ctx)
      const { role, topic, facts, options } = ctx
      const task = role === 'manager' || role === 'coach' ? role : 'media'
      const r = await router.ask(task, buildRequest(world, role, { topic, facts, options }, '이 상황에서 선수에게 건넬 대사 한 문장을 쓰세요. 선택지는 말하지 마세요.', talkSchema), parseTalk, { fast })
      return r ?? rule
    },
    async medical(ctx) {
      const rule = await ruleDecisions.medical(ctx)
      const s = ctx.injury
      const r = await router.ask('medical', buildRequest(world, 'medical', { injury: s, fatigue: ctx.fatigue }, `회복 일수를 ${s.minDays}~${s.maxDays}일 안에서 정하세요.`, medicalSchema(s)), parseMedical(s), { fast })
      return withLine(r, rule, rule)
    },
    async coachAdvice(ctx) {
      const rule = await ruleDecisions.coachAdvice(ctx)
      const ratings = weakestRatings(ctx.player)
      const r = await router.ask('coach', buildRequest(world, 'coach', { player: playerBrief(ctx.player), weakest: ctx.weakest }, '훈련 보너스를 붙일 능력치를 하나 고르세요.', coachSchema(ratings)), parseCoach(ratings), { fast })
      return withLine(r, rule, rule)
    },
    async front(ctx) {
      const rule = await ruleDecisions.front(ctx)
      const r = await router.ask('front', buildRequest(world, 'front', { player: playerBrief(ctx.player), level: ctx.level, perfBonus: ctx.perfBonus, age: ctx.age, canTrade: ctx.canTrade }, `이 선수를 승격, 강등, 유지${ctx.canTrade ? ', 트레이드(trade)' : ''} 중 어떻게 할지 정하세요. 트레이드 가능 여부: ${ctx.canTrade ? '가능' : '불가'}.`, frontSchema), parseFront(ctx.level, ctx.canTrade), { fast })
      // 규칙이 정한 방향과 반대(승격↔강등)로 가는 LLM 답은 쓰지 않는다. 이름 등으로 승격을 유도하지 못하게 규칙을 한계로 둔다.
      if (r && ((r.move === 'promote' && rule.move === 'demote') || (r.move === 'demote' && rule.move === 'promote'))) return rule
      return withLine(r, rule, rule)
    },
    async positionAdvice(ctx) {
      const rule = await ruleDecisions.positionAdvice(ctx)
      if (!ctx.candidates.length) return rule
      const cands = ctx.candidates.map((c, i) => ({ index: i, ...c }))
      const r = await router.ask('manager', buildRequest(world, 'manager', { player: playerBrief(ctx.player), candidates: cands }, '후보 중 하나를 권하거나(index) 권하지 않으면 -1을 고르세요.', positionSchema(cands.length)), parsePosition(ctx.candidates), { fast })
      return withLine(r, rule, rule)
    },
    async lineup(ctx) {
      const rule = await ruleDecisions.lineup(ctx)
      if (ctx.order.length !== 9) return rule
      const r = await router.ask('manager', buildRequest(world, 'manager', ctx, '오늘 선발 타순(1~9번, id)을 정하세요. 필요하면 벤치 선수로 교체(swaps, canPlay 포지션만)하고, 선발 투수와 작전 계획(plan)도 정하세요. 불펜·대타·대주자·대수비는 목록에 있는 id만 쓰세요. 대타·대주자·대수비 목록은 교체(swaps) 뒤의 벤치에서 고르고, 마무리는 필승조(setupIds)와 롱릴리프(longReliefIds)에 중복해서 넣지 마세요.', lineupSchema(ctx)), parseLineup(ctx), { fast })
      return withLine(r, rule, rule)
    },
    async media(ctx) {
      const rule = await ruleDecisions.media(ctx)
      const r = await router.ask('media', buildRequest(world, 'media', { tone: ctx.tone, summary: ctx.summary }, '기사 한 줄과 인기도 변화(-5~5)를 정하세요.', mediaSchema), parseMedia(ctx.tone), { fast })
      return withLine(r, rule, rule)
    },
  }
}
