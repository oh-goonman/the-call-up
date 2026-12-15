import { teamDisplayName } from '../data/teams'
import { retarget } from './my-contract'
import { overall } from './overall'
import { CLAIM_MARGIN, DFA_DAYS, OUTRIGHT_REFUSE_SERVICE } from './rules'
import { addToForty, bestMinor, exchangeMlbAaa, isActiveMlb, removeFromForty, serviceYears, swapPlayers } from './roster'
import type { CareerEvent } from './events'
import { addNews, clubKey, type Waiver, type World } from './world'
import { refsOf } from './news'

/** MLB 선수를 방출 대기(DFA)시킨다: 같은 종류 마이너 최고 선수와 자리를 바꿔 AAA 이하로 내려가고 40인에서 빠진다. */
export function dfa(world: World, teamId: string, id: string): { replacement: string } {
  if (!isActiveMlb(world, id) || !world.clubs[clubKey(teamId, 'MLB')].includes(id)) throw new Error('DFA할 수 없는 선수입니다')
  if (world.waivers.some(w => w.id === id)) throw new Error('이미 웨이버 대기 중입니다')
  const p = world.players[id], best = bestMinor(world, teamId, p.position === 'P', p.position, true)
  if (!best) throw new Error(`AAA에 대체 선수가 없습니다: ${teamId}`)
  removeFromForty(world, teamId, id)
  exchangeMlbAaa(world, teamId, id, best.id)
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
      return id !== world.me.playerId && !wait.has(id) && world.status[id].il === null && !world.status[id].rule5 && (p.position === 'P' ? q.position === 'P' : q.position === p.position)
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
      if (w.id === world.me.playerId) { world.me.pendingOffer = null; world.me.pendingConsent = null; retarget(world) }
      else addNews(world, `웨이버 영입: ${teamDisplayName(w.teamId, 'MLB')} → ${teamDisplayName(c.claimant, 'MLB')} — ${world.players[w.id].name}`, 'transfer', false, { tag: '웨이버 영입', refs: refsOf(world, [w.id]) })
    } else { world.status[w.id].outrighted = true; outrighted.push(w.id) }
  }
  return { claimed, outrighted }
}

/** resolveWaivers 뒤 내 선수가 청구·아웃라이트됐으면 소식을 남긴다(시즌 중·비시즌 공용). */
export function settleWaivers(world: World, note: (kind: CareerEvent['kind'], text: string, from?: CareerEvent['from']) => void, o: { all?: boolean } = {}): void {
  const st = world.status[world.me.playerId], again = st.outrighted
  const wv = resolveWaivers(world, o)
  if (wv.claimed.some(c => c.id === world.me.playerId) || wv.outrighted.includes(world.me.playerId)) world.me.setback = 'waiver'
  if (wv.claimed.some(c => c.id === world.me.playerId)) note('trade', '웨이버 청구로 다른 구단으로 옮겼습니다', 'front')
  if (!wv.outrighted.includes(world.me.playerId)) return
  note('demotion', '아웃라이트로 40인 명단에서 제외됐습니다', 'front')
  if (!world.me.retired && (again || serviceYears(st) >= OUTRIGHT_REFUSE_SERVICE)) {
    world.me.choice = { kind: 'outright' }
    note('consent', '아웃라이트를 거부하고 FA가 될 수 있습니다. 거부하면 남은 계약이 사라지고, 답하지 않으면 마이너에 남습니다')
  }
}
