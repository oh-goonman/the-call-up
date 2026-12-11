import { ruleDecisions, type Decisions } from '../career/decisions'
import { weakestRatings } from '../career/training'
import type { World } from '../career/world'
import type { Router } from '../llm/route'
import { buildRequest, playerBrief } from './prompts'
import { coachSchema, frontSchema, lineupSchema, mediaSchema, medicalSchema, parseCoach, parseFront, parseLineup, parseMedia, parseMedical, parsePosition, positionSchema } from './schemas'

/** LLM 결정을 시도하고, 못 쓰면(담당 없음·실패·검증 탈락) 규칙 결정을 쓴다. 대사만 못 쓰면 규칙 대사로 바꾼다. */
export function createNpcDecisions(world: World, router: Router, o: { fast?: boolean } = {}): Decisions {
  const fast = o.fast
  const withLine = <T extends { line: string }>(r: T | null, rule: { line: string }, fallback: T): T =>
    r === null ? fallback : { ...r, line: r.line || rule.line }
  return {
    negotiate: ruleDecisions.negotiate,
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
      const ids = ctx.order.map(x => x.id)
      if (ids.length !== 9) return rule
      const r = await router.ask('manager', buildRequest(world, 'manager', { lineup: ctx.order, myId: ctx.myId }, '오늘 타순(1~9번)을 id 순서로 정하세요. 선수는 바꿀 수 없습니다.', lineupSchema(ids.length)), parseLineup(ids), { fast })
      return withLine(r, rule, rule)
    },
    async media(ctx) {
      const rule = await ruleDecisions.media(ctx)
      const r = await router.ask('media', buildRequest(world, 'media', { tone: ctx.tone, summary: ctx.summary }, '기사 한 줄과 인기도 변화(-5~5)를 정하세요.', mediaSchema), parseMedia(ctx.tone), { fast })
      return withLine(r, rule, rule)
    },
  }
}
