import { lines, ruleDecisions, type Decisions } from '../career/decisions'
import { counterAt } from '../career/negotiation'
import type { World } from '../career/world'
import type { Router } from '../llm/route'
import { statSheet } from '../career/perf'
import { buildRequest, playerBrief } from './prompts'
import { frontSchema, lineupSchema, swapOptions, mediaSchema, medicalSchema, negotiationSchema, parseFront, parseLineup, parseMedia, parseMedical, parseNegotiation, parsePosition, positionSchema } from './schemas'

/** 선발을 정하는 AI에게는 선수마다 핵심 지표만 붙인다(전부 보내면 너무 길다) */
const CORE = ['OPS', 'wRC+', 'HR', 'SB', 'ERA', 'FIP', 'K%', 'BB%']
function withStats<T extends Record<string, unknown>>(world: World, state: T): T {
  const core = (p: { id: string }) => ({ ...p, stats: Object.fromEntries(Object.entries(statSheet(world, p.id)).filter(([k]) => CORE.includes(k))) })
  const out: Record<string, unknown> = { ...state }
  for (const key of ['order', 'bench', 'starters', 'relievers']) if (Array.isArray(out[key])) out[key] = (out[key] as { id: string }[]).map(p => (world.players[p.id] ? core(p) : p))
  return out as T
}

/** LLM 결정을 시도하고, 못 쓰면(담당 없음·실패·검증 탈락) 규칙 결정을 쓴다. LLM은 값만 고르고 대사는 고정 틀이다. */
export function createNpcDecisions(world: World, router: Router, o: { fast?: boolean } = {}): Decisions {
  const fast = o.fast
  return {
    async negotiate(ctx) {
      const rule = await ruleDecisions.negotiate(ctx)
      const { teamId, kind, round, demand, cap, trust } = ctx
      const r = await router.ask('front', buildRequest(world, 'front', { kind, round, demand, cap, trust, stats: statSheet(world, world.me.playerId) },
        '선수의 요구(demand)를 cap을 넘지 않게 수락(accept) 또는 역제안(counter)하세요. salaryK는 연봉(천 달러 단위)입니다. ', negotiationSchema, teamId), parseNegotiation, { fast })
      if (!r) return rule
      // 한도 밖 답은 negotiation.ts가 숫자를 잘라내 대사와 어긋나므로 통째로 버린다.
      const within = (t: { salaryK: number; years: number }) => t.salaryK <= cap.salaryK && t.years <= cap.years
      const valid = r.action === 'accept' ? within(demand) : within(r) && r.salaryK >= counterAt(cap, round).salaryK
      if (!valid) return rule
      return { ...r, line: lines.negotiate(r.action, r) }
    },
    async medical(ctx) {
      const rule = await ruleDecisions.medical(ctx)
      const s = ctx.injury
      const r = await router.ask('medical', buildRequest(world, 'medical', { injury: s, fatigue: ctx.fatigue }, `회복 일수를 ${s.minDays}~${s.maxDays}일 안에서 정하세요.`, medicalSchema(s)),
        parseMedical(s), { fast })
      return r ? { ...r, line: lines.medical(ctx.injury.name, r.recoveryDays, ctx.day) } : rule
    },
    async front(ctx) {
      const rule = await ruleDecisions.front(ctx)
      const r = await router.ask('front', buildRequest(world, 'front', { player: playerBrief(ctx.player), stats: statSheet(world, ctx.player.id), level: ctx.level,
        perfBonus: ctx.perfBonus, age: ctx.age, canTrade: ctx.canTrade }, `이 선수를 승격, 강등, 유지${ctx.canTrade ? ', 트레이드(trade)' : ''} 중 어떻게 할지 정하세요.${ctx.canTrade ? ' 트레이드는 드문 일이니 뚜렷한 까닭(성적 부진, 출전 기회 부족, 약팀의 계약 마지막 해)이 없으면 고르지 마세요.' : ''} 트레이드 가능 여부: ${ctx.canTrade ? '가능' : '불가'}.`, frontSchema), parseFront(ctx.level, ctx.canTrade), { fast })
      // 규칙이 정한 방향과 반대(승격↔강등)로 가는 LLM 답은 쓰지 않는다. 이름 등으로 승격을 유도하지 못하게 규칙을 한계로 둔다.
      if (r && ((r.move === 'promote' && rule.move === 'demote') || (r.move === 'demote' && rule.move === 'promote'))) return rule
      return r ? { ...r, line: lines.front(r.move, ctx.day) } : rule
    },
    async positionAdvice(ctx) {
      const rule = await ruleDecisions.positionAdvice(ctx)
      if (!ctx.candidates.length) return rule
      const cands = ctx.candidates.map((c, i) => ({ index: i, ...c }))
      const r = await router.ask('manager', buildRequest(world, 'manager', { player: playerBrief(ctx.player), candidates: cands }, '후보 중 하나를 권하거나(index) 권하지 않으면 -1을 고르세요.',
        positionSchema(cands.length)), parsePosition(ctx.candidates), { fast })
      return r ? { ...r, line: r.pick ? lines.position(r.pick) : '' } : rule
    },
    async lineup(ctx) {
      const rule = await ruleDecisions.lineup(ctx)
      if (ctx.order.length !== 9) return rule
      const { npcTeam, myId: _, locked: __, ...state } = ctx   // 누가 사용자의 선수인지는 알리지 않는다
      const r = await router.ask('manager', buildRequest(world, 'manager', { ...withStats(world, state), swapOptions: swapOptions(ctx) },
        '오늘 경기의 기용을 정하세요. order는 1번부터 9번까지의 타순입니다. 교체는 swapOptions의 key 중에서 골라 swaps에 적습니다(최대 2개, 필요 없으면 빈 배열). heart에는 3~5번 자리 번호를, lower에는 6~9번 자리 번호를 새 타순대로 적습니다(교체한 선수는 빠진 선수의 자리를 잇습니다). 선발 투수와 작전 계획(plan)도 정하세요. 불펜·대타·대주자·대수비는 목록에 있는 id만 쓰세요. 대타·대주자·대수비 목록은 교체 뒤의 벤치에서 고르고, 마무리는 필승조(setupIds)와 롱릴리프(longReliefIds)에 중복해서 넣지 마세요.', lineupSchema(ctx), npcTeam), parseLineup(ctx), { fast })
      return r ?? rule
    },
    async media(ctx) {
      const rule = await ruleDecisions.media(ctx)
      const r = await router.ask('media', buildRequest(world, 'media', { tone: ctx.tone, summary: ctx.summary, season: statSheet(world, world.me.playerId) },
        `이 경기 기록에 대한 인기도 변화를 정하세요. ${ctx.tone === 'bad' ? '부진이므로 -5~0' : '활약이므로 0~5'} 사이 정수입니다.`, mediaSchema(ctx.tone)), parseMedia(ctx.tone), { fast })
      return r ? { ...rule, popularityDelta: r.popularityDelta } : rule
    },
  }
}
