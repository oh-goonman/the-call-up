import { joinText } from '../util'
import { withChecks } from './checks'
import { reviewReason } from './notice-reason'
import { isCool } from './chat'
import { absDay, benchStreak, roll } from './form'
import { frontLevel, frontView, trend } from './perf'
import { applyFront } from './offseason'
import { serviceYears } from './roster'
import { TALK } from './rules'
import type { Pending } from './talks'
import { canTradeMe } from './trade'
import { clubKey, type World } from './world'

const T = TALK.trade

/** 트레이드를 요청할 만한 까닭. 없으면 null */
export function tradeFacts(world: World): string | null {
  const { me } = world, st = world.status[me.playerId]
  const run = world.players[me.playerId].position === 'P' ? 0 : benchStreak(world)
  const { w, l } = world.standings[clubKey(me.teamId, 'MLB')]
  return run >= T.bench ? `${run}경기 연속 선발에서 빠졌습니다.`
    : me.level !== 'MLB' ? (st.proSeasons >= T.proSeasons ? `프로에서 ${st.proSeasons}시즌을 보냈지만 아직 마이너에 있습니다.` : null)
    : w + l >= T.games && w / (w + l) < T.pct && serviceYears(st) >= T.service ? `팀 성적이 ${w}승 ${l}패입니다.` : null
}

/** 트레이드를 요청할지 묻는 조건. 판정만 한다 */
export function tradeTalk(world: World): Pending | null {
  if (world.me.tradeRequest || !canTradeMe(world) || isCool(world, 'front.trade', world.dayIndex)) return null
  const facts = tradeFacts(world)
  return facts ? { topic: 'front.trade', facts, p: T.p } : null
}

/** 시즌 중간(연 1회)·종료 평가. 판정만 한다 */
export function reviewTalk(world: World, when: 'mid' | 'end'): Pending | null {
  const { me } = world
  if (me.retired || me.freeAgent) return null
  const last = me.cool?.['front.review']
  // last는 absDay라 올해 것인지는 올해 0일과 견준다
  if (when === 'mid' && (world.dayIndex < TALK.review.day || (last !== undefined && last >= absDay(world, 0)))) return null
  // 중간 평가는 프런트 한마디(opinion.ts)와 같은 기준, 종료 평가는 시즌 전체만 본다
  const score = frontLevel(world, me.playerId)
  const { long, spread } = trend(world, me.playerId, undefined, frontView(world, me.playerId))
  const flow = when !== 'end' || spread === undefined ? '' : score > long ? '최근 여러 시즌보다 올해 성적이 좋습니다.' : score < long ? '최근 여러 시즌보다 올해 성적이 낮습니다.' : '최근 여러 시즌과 비슷한 성적입니다.'
  const verdict = score >= 1 ? '기대 이상' : score <= -1 ? '기대 이하' : '기대 수준'
  return { topic: 'front.review', facts: withChecks(joinText(`시즌 ${when === 'mid' ? '중간' : '종료'} 평가: ${verdict}.`, flow), reviewReason(world, when, score)),
    ctx: { good: score >= 1 ? 1 : 0, ...(Math.abs(score) < 1 && { even: 1 }) }, p: 1 }
}

/** 요청이 살아 있으면 트레이드를 알아본다. 받겠다는 팀이 없으면 아무 소식도 남기지 않는다 */
export function pursueTrade(world: World, note: Parameters<typeof applyFront>[3]): void {
  const { me } = world, req = me.tradeRequest
  if (!req) return
  if (req.club !== clubKey(me.teamId, me.level) || absDay(world) > req.until) { delete me.tradeRequest; return }
  if (world.dayIndex % T.every !== T.weekday || roll(world, 'front.trade', world.dayIndex) >= T.tryP || !canTradeMe(world)) return
  applyFront(world, 'trade', '', (kind, text, from, veto, official) => {
    if (kind === 'news') return
    delete me.tradeRequest // 거부권으로 보류돼도 요청은 끝난다
    note(kind, text.trim(), from, veto, official) // 대사가 없어 끝에 빈칸이 남는다
  })
}
