import { teamDisplayName, TEAMS, type Level } from '../data/teams'
import { adjustTrust, remember } from '../npc/state'
import type { Player } from '../sim/types'
import { isFreeAgent, retarget } from './my-contract'
import { overall } from './overall'
import { absDay } from './form'
import { levelPerfBonus, perfBonus } from './perf'
import { bestMinor, serviceYears, swapPlayers } from './roster'
import { payrollRoom } from './market'
import { giftPlayer, replaceable } from './freeagents'
import { LEVEL_MEAN } from './generate'
import { NEG_TRUST_VETO, PICK_CONTEND_MULT, PICK_REBUILD_MULT, PICK_TRADE_ROUNDS, PICK_VALUE, TRADE_DEADLINE, TRADE_OPEN_WEEK, TRADE_MARGIN, TRADES_PER_CHECK, CASH_PER_POINT,
  PACKAGE_CHANCE, PROSPECT_BASE, RETAIN_MIN_SALARY_K, RETAIN_PCTS, PROSPECT_WEIGHT, PROSPECT_AGE_END, VETO_SERVICE, VETO_TEAM_YEARS } from './rules'
import { dateOfDay } from './schedule'
import { addNews, clubKey, clubOf, worldRng, type TradeSweet, type World } from './world'
import { refsOf } from './news'
import { byId } from '../util'
import { mlbPct } from './standings'
import { nextDraftYear, pickKey, pickOwner } from './draft'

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

/** 그 팀이 보는 지명권 값(능력치 점수 단위). 리빌딩 팀은 더 높게 친다. */
export const pickValue = (world: World, teamId: string, round: number): number =>
  PICK_VALUE[round - 1] * (teamMode(world, teamId) === 'rebuild' ? PICK_REBUILD_MULT : PICK_CONTEND_MULT)

export type Pick = { year: number; round: number; orig: string }
/** 팀이 가진 거래 가능한 지명권: 다음 두 번의 드래프트, 1~PICK_TRADE_ROUNDS라운드. */
export function tradablePicks(world: World, teamId: string): Pick[] {
  const y0 = nextDraftYear(world)
  return [y0, y0 + 1].flatMap(year => Array.from({ length: PICK_TRADE_ROUNDS }, (_, i) => i + 1).flatMap(round =>
    TEAMS.filter(t => pickOwner(world, year, round, t.id) === teamId).map((t): Pick => ({ year, round, orig: t.id }))))
}
export const pickText = (p: Pick): string => `${p.year}년 ${p.round}라운드 지명권(${teamDisplayName(p.orig, 'MLB')} 원 소속)`

/** 마이너 유망주의 값: 메이저 수준까지 클 여지(나이가 어릴수록)를 더해 기준 능력치 위의 만큼. 리빌딩 팀은 더 높게 친다. */
export function prospectValue(world: World, teamId: string, id: string, lv: Level): number {
  const p = world.players[id], room = Math.max(0, Math.min(1, (PROSPECT_AGE_END - p.age) / 8))
  const proj = overall(p) + (LEVEL_MEAN.MLB - LEVEL_MEAN[lv]) * room * 0.6
  return Math.max(0, proj - PROSPECT_BASE) * PROSPECT_WEIGHT * (teamMode(world, teamId) === 'rebuild' ? PICK_REBUILD_MULT : PICK_CONTEND_MULT)
}

type Sweet = TradeSweet

/**
 * 받는 팀 y의 부족분(deficit)을 x가 메울 수 있는 방법들. 모두 같은 단위(능력치 점수)로 치러서,
 * 값이 y에 deficit 이상이고 x의 남는 이득(room)을 넘지 않을 때만 나온다.
 */
function sweeteners(world: World, x: string, y: string, a: string, lv: Level, deficit: number, room: number): Sweet[] {
  const out: Sweet[] = []
  for (const p of tradablePicks(world, x))
    if (pickValue(world, y, p.round) >= deficit && pickValue(world, x, p.round) <= room) out.push({ kind: 'pick', pick: p })
  const contract = world.status[a].contract
  if (lv === 'MLB' && contract && !contract.retained && contract.salaryK >= RETAIN_MIN_SALARY_K) {
    const pct = RETAIN_PCTS.find(q => (q * contract.salaryK) / CASH_PER_POINT >= deficit)
    if (pct !== undefined && (pct * contract.salaryK) / CASH_PER_POINT <= room) out.push({ kind: 'retain', pct })
  }
  const amountK = Math.ceil((deficit * CASH_PER_POINT) / 100) * 100
  if (amountK / CASH_PER_POINT <= room && payrollRoom(world, x) >= amountK * 2) out.push({ kind: 'cash', amountK })
  return out
}

/** 얹는 것을 실제로 치르고, 소식에 붙일 문구를 돌려준다. x가 보내는 팀, y가 받는 팀, a는 x가 내보내는 선수. */
function applySweet(world: World, x: string, y: string, a: string, sweet: Sweet): string {
  const X = teamDisplayName(x, 'MLB'), Y = teamDisplayName(y, 'MLB')
  if (sweet.kind === 'pick') { (world.pickOwners ??= {})[pickKey(sweet.pick.year, sweet.pick.round, sweet.pick.orig)] = y; return ` + ${pickText(sweet.pick)}(${X} → ${Y})` }
  if (sweet.kind === 'retain') {
    world.status[a].contract!.retained = { teamId: x, pct: sweet.pct }; (world.retained ??= []).push(a)
    return ` (${X}가 ${world.players[a].name} 연봉의 ${Math.round(sweet.pct * 100)}% 부담)`
  }
  const cash = world.cash ??= {}; cash[x] = (cash[x] ?? 0) - sweet.amountK; cash[y] = (cash[y] ?? 0) + sweet.amountK
  return ` + 현금 ${Math.round(sweet.amountK / 10)}만 달러(${X} → ${Y})`
}

const FARM: Level[] = ['AAA', 'AA', 'A+', 'A']

/**
 * 유망주 패키지: x가 y의 메이저 선수 b를 받고, 메이저 선수 a(없을 수도 있음)와 마이너 유망주 p를 보낸다.
 * 두 팀 모두 자기 기준의 값으로 TRADE_MARGIN 이상 이득이어야 한다. 성사되면 `{ a, b, p }`를 돌려준다.
 */
function tryPackage(world: World, x: string, y: string): { a: string | null; b: string; p: string } | null {
  if (teamMode(world, x) !== 'contend' || teamMode(world, y) !== 'rebuild') return null // 우승을 노리는 팀이 리빌딩 팀에서 베테랑을 사 온다
  const free = (id: string) => id !== world.me.playerId && idle(world, id) && world.status[id].injury === null
  const mlbX = world.clubs[clubKey(x, 'MLB')].filter(free).sort(byId), mlbY = world.clubs[clubKey(y, 'MLB')].filter(free).sort(byId)
  const farm = FARM.flatMap(lv => world.clubs[clubKey(x, lv)].filter(free).map(id => ({ id, lv, cx: prospectValue(world, x, id, lv), cy: prospectValue(world, y, id, lv) })))
    .filter(f => !barred(world, f.id, y)).sort((s, t) => byId(s.id, t.id))
  if (!farm.length) return null
  const maxCy = Math.max(...farm.map(f => f.cy))
  const tvX = new Map([...mlbX, ...mlbY].map(id => [id, teamValue(world, x, id, 'MLB')])), tvY = new Map([...mlbX, ...mlbY].map(id => [id, teamValue(world, y, id, 'MLB')]))
  const outBy = new Map<string, string | null>(), repBy = new Map<string, string | null>() // 포지션별로 한 번만 찾는다
  for (const b of mlbY) {
    const pb = world.players[b], key = pb.position
    if (barred(world, b, x)) continue
    for (const a of [null, ...mlbX]) {
      if (a && (!sameKind(world.players[a], pb) || barred(world, a, y))) continue
      // 선수만 받으면(a 없음) x는 가장 약한 같은 종류 메이저 선수를 내보내고, y는 AAA 최고 선수가 올라와 빈 자리를 메운다
      let valX: number, valY: number
      if (a) { valX = tvX.get(b)! - tvX.get(a)!; valY = tvY.get(a)! - tvY.get(b)! }
      else {
        if (!outBy.has(key)) { outBy.set(key, replaceable(world, x, pb.position, 'MLB')); repBy.set(key, bestMinor(world, y, pb.position === 'P', pb.position, true)?.id ?? null) }
        const out = outBy.get(key), rep = repBy.get(key)
        if (!out || !rep) continue
        valX = tvX.get(b)! - teamValue(world, x, out, 'MLB'); valY = teamValue(world, y, rep, 'AAA') - tvY.get(b)!
      }
      if (valX < TRADE_MARGIN || valY + maxCy < TRADE_MARGIN) continue
      for (const f of farm) {
        if (valX - f.cx < TRADE_MARGIN || valY + f.cy < TRADE_MARGIN) continue
        // 받는 팀 그 레벨에 내보낼 같은 포지션 선수가 있어야 한다
        if (!replaceable(world, y, world.players[f.id].position, f.lv)) continue
        return { a, b, p: f.id }
      }
    }
  }
  return null
}

export function isTradeWindow(world: World): boolean {
  if (world.phase === 'offseason') return world.offseasonWeek >= TRADE_OPEN_WEEK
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
      if (rng.next() < PACKAGE_CHANCE) { // 패키지를 먼저 보는 확률. 선수 맞교환이 한도를 다 채우지 않게 한다
        const pk = tryPackage(world, x, y)
        if (pk) {
          const { a, b, p } = pk, pa = a ? world.players[a] : null
          leaving(world, p, x); leaving(world, b, y); if (a) leaving(world, a, x)
          if (a) swapPlayers(world, a, b)
          else giftPlayer(world, y, b, x)
          giftPlayer(world, x, p, y)
          addNews(world, `${teamDisplayName(x, 'MLB')} ↔ ${teamDisplayName(y, 'MLB')}: ${pa ? `${pa.name} 외 ` : ''}유망주 ${world.players[p].name} ↔ ${world.players[b].name}`,
            'transfer', false, { tag: '트레이드', refs: refsOf(world, [a ?? p, b, p]) })
          done.push({ a: a ?? p, b }); used.add(x); used.add(y); hit = true
          break
        }
      }
      for (const lv of ['MLB', 'AAA', 'AA'] as Level[]) {
        const ys = cands(y, lv)
        for (const a of cands(x, lv)) {
          const pa = world.players[a]
          const okPair = (id: string) => sameKind(pa, world.players[id]) && !barred(world, a, y) && !barred(world, id, x)
          const gainX = (id: string) => teamValue(world, x, id, lv) - teamValue(world, x, a, lv), gainY = (id: string) => teamValue(world, y, a, lv) - teamValue(world, y, id, lv)
          let sweet: Sweet | undefined
          let b = ys.find(id => okPair(id) && gainX(id) >= TRADE_MARGIN && gainY(id) >= TRADE_MARGIN)
          if (!b) { // 받는 쪽(y)이 모자라면 x가 지명권·연봉 분담·현금 중 하나를 얹는다. x는 선수에서 얻는 이득이 그 값보다 TRADE_MARGIN 이상 커야 한다
            for (const id of ys) {
              if (!okPair(id) || gainY(id) >= TRADE_MARGIN) continue
              const options = sweeteners(world, x, y, a, lv, TRADE_MARGIN - gainY(id), gainX(id) - TRADE_MARGIN)
              if (options.length) { b = id; sweet = options[Math.floor(rng.next() * options.length)]; break }
            }
          }
          if (!b) continue
          leaving(world, a, x); leaving(world, b, y)
          swapPlayers(world, a, b)
          const X = teamDisplayName(x, 'MLB'), Y = teamDisplayName(y, 'MLB')
          const extra = sweet ? applySweet(world, x, y, a, sweet) : ''
          addNews(world, `${X} ↔ ${Y}: ${pa.name} ↔ ${world.players[b].name}${extra}`, 'transfer', false, { tag: '트레이드', refs: refsOf(world, [a, b]) })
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

function moveByTrade(world: World, swapped: string, to: string, sweet?: Sweet): void {
  const from = world.me.teamId
  leaving(world, world.me.playerId, from); leaving(world, swapped, to)
  const extra = sweet ? applySweet(world, from, to, world.me.playerId, sweet) : ''
  swapPlayers(world, world.me.playerId, swapped)
  if (extra) addNews(world, `${teamDisplayName(from, 'MLB')} ↔ ${teamDisplayName(to, 'MLB')}: ${world.players[world.me.playerId].name} ↔ ${world.players[swapped].name}${extra}`,
    'transfer', false, { tag: '트레이드', refs: refsOf(world, [world.me.playerId, swapped]) })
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
    let b: string | undefined, sweet: Sweet | undefined
    if (bs.length) b = bs.reduce((a, c) => (gap(c) > gap(a) || (gap(c) === gap(a) && byId(c, a) < 0) ? c : a))
    else { // 상대가 모자라게 보면 내 구단이 지명권·연봉 분담·현금을 얹는다
      for (const c of world.clubs[clubKey(y, lv)].filter(c => idle(world, c) && world.status[c].injury === null && sameKind(me, world.players[c]) && !barred(world, c, mine)).sort(byId)) {
        const mineGain = teamValue(world, mine, c, lv) - teamValue(world, mine, id, lv)
        if (gap(c) <= TRADE_MARGIN) continue
        const options = sweeteners(world, mine, y, id, lv, gap(c) - TRADE_MARGIN, mineGain + TRADE_MARGIN)
        if (options.length) { b = c; sweet = options[0]; break }
      }
    }
    if (!b) continue
    if (hasVeto(world)) { world.me.pendingTrade = { to: y, swapped: b, ...(sweet && { sweet }) }; return { to: y, swapped: b, pending: true } }
    moveByTrade(world, b, y, sweet)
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
    && (t.sweet?.kind !== 'pick' || pickOwner(world, t.sweet.pick.year, t.sweet.pick.round, t.sweet.pick.orig) === world.me.teamId)
    && (t.sweet?.kind !== 'retain' || !world.status[id].contract?.retained)
  // 이미 무산된 트레이드는 거절해도 신뢰를 잃지 않는다
  if (!ok) { addNews(world, '상황이 바뀌어 트레이드가 무산됐습니다', 'transfer', false, { tag: '트레이드' }); return false }
  if (!accept) {
    adjustTrust(world, 'front', NEG_TRUST_VETO); remember(world, 'front', '트레이드를 거부함'); addNews(world, '트레이드를 거부했습니다', 'transfer', false, { tag: '트레이드' })
    return false
  }
  moveByTrade(world, t.swapped, t.to, t.sweet)
  addNews(world, `${teamDisplayName(t.to, lv)}로 트레이드됐습니다. 동의했습니다`, 'transfer', true, { tag: '트레이드', bio: `${teamDisplayName(t.to, lv)}로 트레이드` })
  return true
}
