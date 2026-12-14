import { isCool } from './chat'
import { absDay, benchStreak, roll } from './form'
import { LEVEL_MEAN } from './generate'
import { headline } from './perf'
import { applyFront } from './offseason'
import { overall } from './overall'
import { perfBonus } from './perf'
import { serviceYears } from './roster'
import { TALK } from './rules'
import type { Pending } from './talks'
import { canTradeMe } from './trade'
import { clubKey, type World } from './world'

const T = TALK.trade

/** 트레이드를 요청할지 묻는 조건. 판정만 한다 */
export function tradeTalk(world: World): Pending | null {
  const { me } = world, st = world.status[me.playerId]
  if (me.tradeRequest || !canTradeMe(world) || isCool(world, 'front.trade', world.dayIndex)) return null
  const run = world.players[me.playerId].position === 'P' ? 0 : benchStreak(world)
  const { w, l } = world.standings[clubKey(me.teamId, 'MLB')]
  const facts = run >= T.bench ? `${run}경기 연속 선발에서 빠졌습니다.`
    : me.level !== 'MLB' ? (st.proSeasons >= T.proSeasons ? `프로에서 ${st.proSeasons}시즌을 보냈지만 아직 마이너에 있습니다.` : null)
    : w + l >= T.games && w / (w + l) < T.pct && serviceYears(st) >= T.service ? `팀 성적이 ${w}승 ${l}패입니다.` : null
  return facts ? { topic: 'front.trade', facts, p: T.p } : null
}

/** 시즌 중간(연 1회)·종료 평가. 판정만 한다 */
export function reviewTalk(world: World, when: 'mid' | 'end'): Pending | null {
  const { me } = world
  if (me.retired || me.freeAgent) return null
  const last = me.cool?.['front.review']
  // last는 absDay라 올해 것인지는 올해 0일과 견준다
  if (when === 'mid' && (world.dayIndex < TALK.review.day || (last !== undefined && last >= absDay(world, 0)))) return null
  const good = overall(world.players[me.playerId]) + perfBonus(world, me.playerId) >= LEVEL_MEAN[me.level]
  const basis = headline(world, me.playerId)
  return { topic: 'front.review', facts: `시즌 ${when === 'mid' ? '중간' : '종료'} 평가: ${good ? '기대 이상' : '기대 이하'}${basis ? ` (${basis})` : ''}`, ctx: { good: good ? 1 : 0 }, p: 1 }
}

/** 요청이 살아 있으면 트레이드를 알아본다. 받겠다는 팀이 없으면 아무 소식도 남기지 않는다 */
export function pursueTrade(world: World, note: Parameters<typeof applyFront>[3]): void {
  const { me } = world, req = me.tradeRequest
  if (!req) return
  if (req.club !== clubKey(me.teamId, me.level) || absDay(world) > req.until) { delete me.tradeRequest; return }
  if (world.dayIndex % T.every !== T.weekday || roll(world, 'front.trade', world.dayIndex) >= T.tryP || !canTradeMe(world)) return
  applyFront(world, 'trade', '', (kind, text, from, veto) => {
    if (kind === 'news') return
    delete me.tradeRequest // 거부권으로 보류돼도 요청은 끝난다
    note(kind, text.trim(), from, veto) // 대사가 없어 끝에 빈칸이 남는다
  })
}
