import { isCool } from './chat'
import { absDay, benchStreak, roll } from './form'
import { applyFront } from './offseason'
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
