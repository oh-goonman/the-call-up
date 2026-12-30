import { futureMerit } from './perf'
import { frontLens } from './lens'
import { teamDisplayName } from '../data/teams'
import { retarget } from './my-contract'
import { CLAIM_MARGIN, DFA_DAYS, DFA_TRADE_CHANCE, OUTRIGHT_REFUSE_SERVICE } from './rules'
import { claimPlayer, releaseToPool } from './freeagents'
import { createRng, hashSeed } from '../sim/rng'
import { hasVeto, isTradeWindow, teamMode } from './trade'
import { addToForty, bestMinor, exchangeMlbAaa, isActiveMlb, mayRefuse, removeFromForty, serviceYears, swapPlayers } from './roster'
import { addNews, clubKey, clubOf, type Waiver, type World } from './world'
import { check, withChecks } from './checks'
import { refsOf, type Note } from './news'
import { byId } from '../util'
import { mlbPct } from './standings'
import { leanEvent } from './leanings'
import { trackMoves } from './club-news'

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

/** 승률 낮은 구단부터 첫 청구 구단과, 그 구단이 내놓을 AAA 선수. */
export function claimants(world: World, w: Waiver, teams = Object.keys(world.forty).filter(t => t !== w.teamId)
  .sort((a, b) => mlbPct(world, a) - mlbPct(world, b) || byId(a, b))): { claimant: string; swapOut: string } | null {
  const p = world.players[w.id], wait = new Set(world.waivers.map(x => x.id))
  for (const t of teams) {
    const cands = world.clubs[clubKey(t, 'AAA')].filter(id => {
      const q = world.players[id]
      return id !== world.me.playerId && !wait.has(id) && world.status[id].il === null && !world.status[id].rule5 && (p.position === 'P' ? q.position === 'P' : q.position === p.position)
    })
    if (!cands.length) continue
    const view = frontLens(world, t), merit = (w: World, id: string) => futureMerit(w, id, undefined, view) // 청구를 판단하는 구단의 눈
    const low = cands.reduce((a, b) => (merit(world, b) < merit(world, a) || (merit(world, b) === merit(world, a) && b < a) ? b : a))
    if (merit(world, w.id) >= merit(world, low) + CLAIM_MARGIN) return { claimant: t, swapOut: low }
  }
  return null
}

/** 청구 순번을 기다리지 않고 우승을 노리는 팀이 트레이드로 데려간다. 원 소속은 같은 자리의 AAA 선수를 받는다 */
function dfaTrade(world: World, w: Waiver): { to: string; back: string } | null {
  if (!isTradeWindow(world) || (w.id === world.me.playerId && hasVeto(world))) return null
  if (createRng(hashSeed(world.seed, 'dfatrade', world.year, w.sinceDay, w.id)).next() >= DFA_TRADE_CHANCE) return null
  const buyers = Object.keys(world.forty).filter(t => t !== w.teamId && teamMode(world, t) === 'contend').sort((a, b) => mlbPct(world, b) - mlbPct(world, a) || byId(a, b))
  const c = claimants(world, w, buyers)
  if (!c || clubOf(world, w.id) !== clubKey(w.teamId, 'AAA')) return null
  swapPlayers(world, w.id, c.swapOut)
  addToForty(world, c.claimant, w.id)
  return { to: c.claimant, back: c.swapOut }
}

/** 7일 지난(all이면 전부) 웨이버를 id 순으로 결판: 트레이드, 청구(AAA끼리 교환), 방출, 아웃라이트. */
export function resolveWaivers(world: World, o: { all?: boolean } = {}): { claimed: { id: string; to: string }[]; traded: { id: string; to: string; back: string }[]; outrighted: string[] } {
  const claimed: { id: string; to: string }[] = [], traded: { id: string; to: string; back: string }[] = [], outrighted: string[] = []
  const due = world.waivers.filter(w => o.all || world.dayIndex - w.sinceDay >= DFA_DAYS).sort((a, b) => (a.id < b.id ? -1 : 1))
  for (const w of due) {
    world.waivers.splice(world.waivers.indexOf(w), 1)
    if (!world.players[w.id]) continue
    const deal = dfaTrade(world, w)
    if (deal) {
      const { to: buyer, back } = deal
      traded.push({ id: w.id, ...deal })
      if (w.id === world.me.playerId) { world.me.pendingOffer = null; world.me.pendingConsent = null; retarget(world) }
      else addNews(world, `DFA 트레이드 ${teamDisplayName(w.teamId, 'MLB')} ↔ ${teamDisplayName(buyer, 'MLB')}: ${world.players[w.id].name} ↔ ${world.players[back].name}`, 'transfer', false,
        { tag: '트레이드', refs: refsOf(world, [w.id, back]) })
      continue
    }
    const c = claimants(world, w)
    if (c) {
      trackMoves(world, [w.id], '웨이버', () => claimPlayer(world, w.teamId, w.id, c.claimant, c.swapOut))
      claimed.push({ id: w.id, to: c.claimant })
      if (w.id === world.me.playerId) { world.me.pendingOffer = null; world.me.pendingConsent = null; retarget(world) }
      else addNews(world, `웨이버 영입: ${teamDisplayName(w.teamId, 'MLB')} → ${teamDisplayName(c.claimant, 'MLB')} — ${world.players[w.id].name}`, 'transfer', false,
        { tag: '웨이버 영입', refs: refsOf(world, [w.id]) })
    } else if (w.id !== world.me.playerId && mayRefuse(world.status[w.id])) { // 마이너행을 거부할 선수는 방출한다
      releaseToPool(world, w.teamId, w.id); world.status[w.id].faCut = true
      leanEvent(world, w.id, 'release')
      addNews(world, `방출: ${teamDisplayName(w.teamId, 'MLB')} — ${world.players[w.id].name}`, 'transfer', false, { tag: '방출', refs: refsOf(world, [w.id]) })
    } else { world.status[w.id].outrighted = true; outrighted.push(w.id) }
  }
  return { claimed, traded, outrighted }
}

/** resolveWaivers 뒤 내 선수가 청구·아웃라이트됐으면 소식을 남긴다(시즌 중·비시즌 공용). */
export function settleWaivers(world: World, note: Note, o: { all?: boolean } = {}): void {
  const st = world.status[world.me.playerId], again = st.outrighted
  const from = world.me.teamId, name = world.players[world.me.playerId].name, club = (t: string) => teamDisplayName(t, 'MLB')
  const wv = resolveWaivers(world, o)
  const mine = wv.traded.find(c => c.id === world.me.playerId)
  if (mine) { world.me.setback = 'waiver'; note('trade', `DFA 대기 중에 다른 구단으로 트레이드됐습니다 (반대급부: ${world.players[mine.back].name})`, 'front', undefined,
    { text: `DFA 트레이드 ${club(from)} ↔ ${club(mine.to)}: ${name} ↔ ${world.players[mine.back].name}`, refs: refsOf(world, [mine.back]) }) }
  if (wv.claimed.some(c => c.id === world.me.playerId) || wv.outrighted.includes(world.me.playerId)) world.me.setback = 'waiver'
  const taken = wv.claimed.find(c => c.id === world.me.playerId)
  if (taken) note('trade', '웨이버 청구로 다른 구단으로 옮겼습니다', 'front', undefined, { text: `웨이버 영입: ${club(from)} → ${club(taken.to)} — ${name}` })
  if (!wv.outrighted.includes(world.me.playerId)) return
  note('demotion', withChecks('아웃라이트로 40인 명단에서 제외됐습니다', check('✕', 'DFA 기간에 데려간 구단이 없음')), 'front')
  if (!world.me.retired && (again || serviceYears(st) >= OUTRIGHT_REFUSE_SERVICE)) {
    world.me.choice = { kind: 'outright' }
    note('consent', '아웃라이트를 거부하고 FA가 될 수 있습니다. 거부하면 남은 계약이 사라지고, 답하지 않으면 마이너에 남습니다')
  }
}
