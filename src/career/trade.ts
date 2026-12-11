import { teamDisplayName, TEAMS, type Level } from '../data/teams'
import type { Player } from '../sim/types'
import { isFreeAgent, retarget } from './my-contract'
import { overall } from './overall'
import { swapPlayers } from './roster'
import { TRADE_DEADLINE, TRADE_MARGIN, TRADES_PER_CHECK } from './rules'
import { dateOfDay } from './schedule'
import { addNews, clubKey, clubOf, worldRng, type World } from './world'

const byId = (a: string, b: string): number => (a < b ? -1 : 1)
const PARTNERS = 3
const sameKind = (a: Player, b: Player) => (a.position === 'P') === (b.position === 'P') && (a.position === 'P' || a.position === b.position)
const idle = (world: World, id: string) => !world.waivers.some(w => w.id === id) && world.status[id].il === null

export function teamMode(world: World, teamId: string): 'contend' | 'rebuild' {
  const s = world.standings[clubKey(teamId, 'MLB')]
  return s.w + s.l === 0 || s.w / (s.w + s.l) >= 0.5 ? 'contend' : 'rebuild'
}

export function teamValue(world: World, teamId: string, id: string): number {
  const p = world.players[id]
  return teamMode(world, teamId) === 'contend' ? overall(p) : overall(p) + (30 - p.age) * 0.6
}

export function isTradeWindow(world: World): boolean {
  if (world.phase === 'offseason') return world.offseasonWeek >= 3
  if (world.phase !== 'season') return false
  const d = dateOfDay(world.dayIndex)
  return d.month < TRADE_DEADLINE.month || (d.month === TRADE_DEADLINE.month && d.dom <= TRADE_DEADLINE.day)
}

/** 구단 간 선수 맞교환. 창이 닫혀 있으면 월드와 RNG를 건드리지 않는다. */
export function runTrades(world: World): { a: string; b: string }[] {
  if (!isTradeWindow(world)) return []
  const rng = worldRng(world), done: { a: string; b: string }[] = [], used = new Set<string>()
  const shuffle = <T,>(xs: T[]): T[] => { for (let i = xs.length - 1; i > 0; i--) { const j = Math.floor(rng.next() * (i + 1)); [xs[i], xs[j]] = [xs[j], xs[i]] } return xs }
  const free = (id: string) => id !== world.me.playerId && idle(world, id) && world.status[id].injury === null
  const cands = (t: string, lv: Level) => world.clubs[clubKey(t, lv)].filter(free).sort(byId)
  const ids = TEAMS.map(t => t.id).sort(byId)
  for (const x of shuffle([...ids])) {
    if (done.length >= TRADES_PER_CHECK) break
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
            return sameKind(pa, pb)
              && teamValue(world, x, id) - teamValue(world, x, a) >= TRADE_MARGIN && teamValue(world, y, a) - teamValue(world, y, id) >= TRADE_MARGIN
          })
          if (!b) continue
          swapPlayers(world, a, b)
          addNews(world, `${teamDisplayName(x, 'MLB')} ↔ ${teamDisplayName(y, 'MLB')}: ${pa.name} ↔ ${world.players[b].name}`)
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

export const canTradeMe = (world: World): boolean => isTradeWindow(world) && !isFreeAgent(world) && idle(world, world.me.playerId)

/** 내 선수를 다른 구단 선수와 맞바꾼다. 창이 닫혔거나 내 선수가 IL·웨이버 대기면 null. */
export function tradeMe(world: World): { to: string; swapped: string } | null {
  const id = world.me.playerId, me = world.players[id]
  if (!canTradeMe(world)) return null
  const k = clubOf(world, id), mine = world.me.teamId, lv = k.slice(k.lastIndexOf(':') + 1) as Level
  const pct = (t: string) => { const s = world.standings[clubKey(t, 'MLB')]; return s.w + s.l ? s.w / (s.w + s.l) : 0 }
  const teams = TEAMS.map(t => t.id).filter(t => t !== mine).sort((a, b) => pct(b) - pct(a) || byId(a, b))
  for (const y of teams) {
    const gap = (b: string) => teamValue(world, y, b) - teamValue(world, y, id)
    const bs = world.clubs[clubKey(y, lv)].filter(b => idle(world, b) && world.status[b].injury === null && sameKind(me, world.players[b])
      && gap(b) <= 0 && teamValue(world, mine, b) - teamValue(world, mine, id) >= 0)
    if (!bs.length) continue
    const b = bs.reduce((a, c) => (gap(c) > gap(a) || (gap(c) === gap(a) && byId(c, a) < 0) ? c : a))
    swapPlayers(world, id, b)
    world.me.pendingConsent = null; world.me.pendingOffer = null
    retarget(world)
    return { to: y, swapped: b }
  }
  return null
}
