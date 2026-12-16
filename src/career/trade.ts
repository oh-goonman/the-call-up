import { teamDisplayName, TEAMS, type Level } from '../data/teams'
import { adjustTrust, remember } from '../npc/state'
import type { Player } from '../sim/types'
import { isFreeAgent, retarget } from './my-contract'
import { overall } from './overall'
import { absDay } from './form'
import { levelPerfBonus, perfBonus } from './perf'
import { serviceYears, swapPlayers } from './roster'
import { NEG_TRUST_VETO, OFFSEASON, TRADE_DEADLINE, TRADE_MARGIN, TRADES_PER_CHECK, VETO_SERVICE, VETO_TEAM_YEARS } from './rules'
import { dateOfDay } from './schedule'
import { addNews, clubKey, clubOf, worldRng, type World } from './world'
import { refsOf } from './news'
import { byId } from '../util'
import { mlbPct } from './standings'

const PARTNERS = 3
const sameKind = (a: Player, b: Player) => (a.position === 'P') === (b.position === 'P') && (a.position === 'P' || a.position === b.position)
const idle = (world: World, id: string) => !world.waivers.some(w => w.id === id) && world.status[id].il === null && !world.status[id].rule5

export function teamMode(world: World, teamId: string): 'contend' | 'rebuild' {
  const s = world.standings[clubKey(teamId, 'MLB')]
  return s.w + s.l === 0 || s.w / (s.w + s.l) >= 0.5 ? 'contend' : 'rebuild'
}

/** 트레이드에서 보는 값: 능력치와 성적. 리빌딩 팀은 어린 선수를 더 친다. level은 알면 넘긴다(선수를 찾아다니지 않게) */
export function teamValue(world: World, teamId: string, id: string, level?: Level): number {
  const p = world.players[id], value = overall(p) + perfBonus(world, id, level)
  return teamMode(world, teamId) === 'contend' ? value : value + (30 - p.age) * 0.6
}

/** 트레이드로 내보낸 팀은 1년 동안 트레이드로 다시 데려오지 않는다 */
const barred = (world: World, id: string, teamId: string): boolean => {
  const from = world.status[id].tradedFrom
  return from?.team === teamId && absDay(world) - from.at < 1000 // absDay는 한 해가 1000
}
const leaving = (world: World, id: string, teamId: string) => { world.status[id].tradedFrom = { team: teamId, at: absDay(world) } }

export function isTradeWindow(world: World): boolean {
  if (world.phase === 'offseason') return world.offseasonWeek >= OFFSEASON.meetings
  if (world.phase !== 'season') return false
  const d = dateOfDay(world.dayIndex)
  return d.month < TRADE_DEADLINE.month || (d.month === TRADE_DEADLINE.month && d.dom <= TRADE_DEADLINE.day)
}

/** 구단 간 선수 맞교환. 창이 닫혀 있으면 월드와 RNG를 건드리지 않는다. */
export function runTrades(world: World, max = TRADES_PER_CHECK): { a: string; b: string }[] {
  if (!isTradeWindow(world)) return []
  const rng = worldRng(world), done: { a: string; b: string }[] = [], used = new Set<string>()
  const shuffle = <T,>(xs: T[]): T[] => { for (let i = xs.length - 1; i > 0; i--) { const j = Math.floor(rng.next() * (i + 1)); [xs[i], xs[j]] = [xs[j], xs[i]] } return xs }
  const free = (id: string) => id !== world.me.playerId && idle(world, id) && world.status[id].injury === null
  const cands = (t: string, lv: Level) => world.clubs[clubKey(t, lv)].filter(free).sort(byId)
  const ids = TEAMS.map(t => t.id).sort(byId)
  for (const x of shuffle([...ids])) {
    if (done.length >= max) break
    if (used.has(x)) continue
    const partners = shuffle(ids.filter(t => t !== x && !used.has(t))).slice(0, PARTNERS)
    let hit = false
    for (const y of partners) {
      for (const lv of ['MLB', 'AAA', 'AA'] as Level[]) {
        const ys = cands(y, lv)
        for (const a of cands(x, lv)) {
          const pa = world.players[a]
          const b = ys.find(id => {
            const pb = world.players[id]
            return sameKind(pa, pb) && !barred(world, a, y) && !barred(world, id, x)
              && teamValue(world, x, id, lv) - teamValue(world, x, a, lv) >= TRADE_MARGIN && teamValue(world, y, a, lv) - teamValue(world, y, id, lv) >= TRADE_MARGIN
          })
          if (!b) continue
          leaving(world, a, x); leaving(world, b, y)
          swapPlayers(world, a, b)
          addNews(world, `${teamDisplayName(x, 'MLB')} ↔ ${teamDisplayName(y, 'MLB')}: ${pa.name} ↔ ${world.players[b].name}`, 'transfer', false, { tag: '트레이드', refs: refsOf(world, [a, b]) })
          done.push({ a, b }); used.add(x); used.add(y); hit = true
          break
        }
        if (hit) break
      }
      if (hit) break
    }
  }
  return done
}

export const canTradeMe = (world: World): boolean => isTradeWindow(world) && !isFreeAgent(world) && !world.me.pendingTrade && idle(world, world.me.playerId)

export function hasVeto(world: World): boolean {
  const st = world.status[world.me.playerId]
  return !!st.contract?.noTrade || (serviceYears(st) >= VETO_SERVICE && world.year - world.me.teamSince >= VETO_TEAM_YEARS)
}

function moveByTrade(world: World, swapped: string, to: string): void {
  leaving(world, world.me.playerId, world.me.teamId); leaving(world, swapped, to)
  swapPlayers(world, world.me.playerId, swapped)
  world.me.pendingConsent = null; world.me.pendingOffer = null
  retarget(world)
}

/** 내 선수를 다른 구단 선수와 맞바꾼다. 거부권이 있으면 보류(pending). 창이 닫혔거나 내 선수가 IL·웨이버 대기면 null. */
export function tradeMe(world: World): { to: string; swapped: string; pending?: true } | null {
  const id = world.me.playerId, me = world.players[id]
  if (!canTradeMe(world)) return null
  const k = clubOf(world, id), mine = world.me.teamId, lv = k.slice(k.lastIndexOf(':') + 1) as Level
  // 부진한 선수는 약한 팀부터, 그 밖에는 우승을 노리는 팀부터 찾는다
  const order = levelPerfBonus(world, id) <= -1 ? -1 : 1
  const teams = TEAMS.map(t => t.id).filter(t => t !== mine && !barred(world, id, t)).sort((a, b) => order * (mlbPct(world, b) - mlbPct(world, a)) || byId(a, b))
  for (const y of teams) {
    const gap = (b: string) => teamValue(world, y, b, lv) - teamValue(world, y, id, lv)
    // 값이 비슷하면(TRADE_MARGIN 안) 맞바꾼다
    const bs = world.clubs[clubKey(y, lv)].filter(b => idle(world, b) && world.status[b].injury === null && sameKind(me, world.players[b]) && !barred(world, b, mine)
      && gap(b) <= TRADE_MARGIN && teamValue(world, mine, b, lv) - teamValue(world, mine, id, lv) >= -TRADE_MARGIN)
    if (!bs.length) continue
    const b = bs.reduce((a, c) => (gap(c) > gap(a) || (gap(c) === gap(a) && byId(c, a) < 0) ? c : a))
    if (hasVeto(world)) { world.me.pendingTrade = { to: y, swapped: b }; return { to: y, swapped: b, pending: true } }
    moveByTrade(world, b, y)
    return { to: y, swapped: b }
  }
  return null
}

/** 보류된 트레이드에 답한다. 그 사이 상대나 내 상황이 바뀌었으면 무산. 성사됐으면 true. */
export function respondTrade(world: World, accept: boolean): boolean {
  const t = world.me.pendingTrade
  if (!t) return false
  world.me.pendingTrade = null
  const id = world.me.playerId, lv = world.me.level
  const ok = !world.me.retired && canTradeMe(world) && world.clubs[clubKey(t.to, lv)].includes(t.swapped)
    && idle(world, t.swapped) && world.status[t.swapped].injury === null && sameKind(world.players[id], world.players[t.swapped])
  // 이미 무산된 트레이드는 거절해도 신뢰를 잃지 않는다
  if (!ok) { addNews(world, '상황이 바뀌어 트레이드가 무산됐습니다', 'transfer', false, { tag: '트레이드' }); return false }
  if (!accept) {
    adjustTrust(world, 'front', NEG_TRUST_VETO); remember(world, 'front', '트레이드를 거부함'); addNews(world, '트레이드를 거부했습니다', 'transfer', false, { tag: '트레이드' })
    return false
  }
  moveByTrade(world, t.swapped, t.to)
  addNews(world, `${teamDisplayName(t.to, lv)}로 트레이드됐습니다. 동의했습니다`, 'transfer', true, { tag: '트레이드', bio: `${teamDisplayName(t.to, lv)}로 트레이드` })
  return true
}
