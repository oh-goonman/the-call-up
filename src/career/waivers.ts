import { LEVELS } from '../data/teams'
import { overall } from './overall'
import { CLAIM_MARGIN, DFA_DAYS } from './rules'
import { addToForty, bestMinor, isActiveMlb, removeFromForty, swapPlayers } from './roster'
import { clubKey, type Waiver, type World } from './world'

/** MLB 선수를 방출 대기(DFA)시킨다: 같은 종류 마이너 최고 선수와 자리를 바꿔 AAA 이하로 내려가고 40인에서 빠진다. */
export function dfa(world: World, teamId: string, id: string): { replacement: string } {
  if (!isActiveMlb(world, id) || !world.clubs[clubKey(teamId, 'MLB')].includes(id)) throw new Error('DFA할 수 없는 선수입니다')
  if (world.waivers.some(w => w.id === id)) throw new Error('이미 웨이버 대기 중입니다')
  const p = world.players[id], best = bestMinor(world, teamId, p.position === 'P', p.position, true)
  if (!best) throw new Error(`AAA에 대체 선수가 없습니다: ${teamId}`)
  const mlb = world.clubs[clubKey(teamId, 'MLB')]
  mlb[mlb.indexOf(id)] = best.id
  best.club[best.club.indexOf(best.id)] = id
  removeFromForty(world, teamId, id); addToForty(world, teamId, best.id)
  if (world.me.playerId === id) {
    world.me.level = LEVELS.find(lv => world.clubs[clubKey(teamId, lv)] === best.club)!
    world.me.pendingConsent = null
  }
  world.waivers.push({ id, teamId, sinceDay: world.dayIndex })
  return { replacement: best.id }
}

const pct = (world: World, t: string): number => {
  const s = world.standings[clubKey(t, 'MLB')]
  return s.w + s.l ? s.w / (s.w + s.l) : 0
}

/** 승률 낮은 구단부터 첫 청구 구단과, 그 구단이 내놓을 AAA 선수. */
export function claimants(world: World, w: Waiver): { claimant: string; swapOut: string } | null {
  const p = world.players[w.id], wait = new Set(world.waivers.map(x => x.id)), teams = Object.keys(world.forty).filter(t => t !== w.teamId)
    .sort((a, b) => pct(world, a) - pct(world, b) || (a < b ? -1 : 1))
  for (const t of teams) {
    const cands = world.clubs[clubKey(t, 'AAA')].filter(id => {
      const q = world.players[id]
      return id !== world.me.playerId && !wait.has(id) && world.status[id].il === null && (p.position === 'P' ? q.position === 'P' : q.position === p.position)
    })
    if (!cands.length) continue
    const low = cands.reduce((a, b) => (overall(world.players[b]) < overall(world.players[a]) || (overall(world.players[b]) === overall(world.players[a]) && b < a) ? b : a))
    if (overall(p) >= overall(world.players[low]) + CLAIM_MARGIN) return { claimant: t, swapOut: low }
  }
  return null
}

/** 7일 지난(all이면 전부) 웨이버를 id 순으로 결판: 청구되면 AAA끼리 교환, 아니면 outright. */
export function resolveWaivers(world: World, o: { all?: boolean } = {}): { claimed: { id: string; to: string }[]; outrighted: string[] } {
  const claimed: { id: string; to: string }[] = [], outrighted: string[] = []
  const due = world.waivers.filter(w => o.all || world.dayIndex - w.sinceDay >= DFA_DAYS).sort((a, b) => (a.id < b.id ? -1 : 1))
  for (const w of due) {
    world.waivers.splice(world.waivers.indexOf(w), 1)
    if (!world.players[w.id]) continue
    const c = claimants(world, w)
    if (c) {
      swapPlayers(world, w.id, c.swapOut)
      addToForty(world, c.claimant, w.id)
      claimed.push({ id: w.id, to: c.claimant })
    } else { world.status[w.id].outrighted = true; outrighted.push(w.id) }
  }
  return { claimed, outrighted }
}
