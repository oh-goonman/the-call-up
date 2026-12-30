import { preserve } from './archive'
import { boostMargin } from './policy-ai'
import { moveOf } from './front-move'
import { signOf } from './front-sign'
import { contextOf, raceOf } from './front-context'
import { dealEvents, LOYALTY_BONUS, leanEvent, leaningsOf, payScore, rivalScore } from './leanings'
import { teamStrength } from './offers'
import { futureMerit as merit, merit as moveMerit } from './perf'
import { frontLens } from './lens'
import { createRng, hashSeed } from '../sim/rng'
import { TEAMS } from '../data/teams'
import { replaceable, signFreeAgent } from './freeagents'
import { marketValue, payrollRoom, payrollShare, salaryOf } from './market'
import { badlyPlaying, mayRefuse, exchangeMlbAaa, optionsLeft, recallWait, optionLimitReached } from './roster'
import { FA_ASK_SPREAD, FA_POOL_MAX, FA_RETIRE_AGE, FA_SIGN_MARGIN, GM_DFA_MARGIN, GM_SWAP_MARGIN, MIN_SALARY_K, QO_SIGN_DISCOUNT, RULE5_MARGIN, youthBonus, DEBUT_BONUS, GM_SWAPS } from './rules'
import { returnRule5 } from './rule5'
import { dfa } from './waivers'
import { isPitcher, clubKey, worldRng, type World } from './world'
import { byId } from '../util'
import { farewellPlayer } from './club-news'


/** 구단 프런트 성향이 바꾼 콜업·교체 마진과 DFA 마진 */
export function gmMargins(world: World, teamId: string): { swap: number; dfa: number; protect: number } {
  const mv = moveOf(world, teamId)
  return { swap: GM_SWAP_MARGIN * mv.swap * contextOf(world, teamId).swap, dfa: GM_DFA_MARGIN * mv.dfa, protect: mv.protect }
}

/** 모든 구단의 2주 점검: AAA에 확실히 더 나은 선수가 있으면 MLB 선수와 맞바꾸거나(강등 불가·옵션 0이면) DFA한다. 구단당 최대 2건. */
export function runGmCheck(world: World): { promoted: string[]; demoted: string[]; dfa: string[] } {
  const out = { promoted: [] as string[], demoted: [] as string[], dfa: [] as string[] }
  const ov = (id: string) => moveMerit(world, id, 'MLB') // MLB 자리를 두고 견준다
  const free = (id: string) => id !== world.me.playerId && !world.waivers.some(w => w.id === id) && world.status[id].il === null
  for (const t of [...TEAMS].sort((a, b) => byId(a.id, b.id))) {
    const { swap, dfa: dfaMargin, protect } = gmMargins(world, t.id)
    const dfaFor = (id: string) => dfaMargin * (1 + protect * Math.min(1, salaryOf(world, id) / 100_000) * 0.5) // 연봉이 높은 선수는 쉽게 못 내린다(스몰마켓형)
    const mlbClub = world.clubs[clubKey(t.id, 'MLB')], aaaClub = world.clubs[clubKey(t.id, 'AAA')], aaClub = world.clubs[clubKey(t.id, 'AA')]
    const up = (id: string) => ov(id) + youthBonus(world.players[id].age) + (world.status[id].mlbDays === 0 ? DEBUT_BONUS : 0)   // 올릴 후보는 젊은 유망주와 데뷔 전 선수에게 기회를 더 준다
    // AAA와 AA(유망주가 한 단계 건너뛰어 올라오기도 한다)에서 가장 나은 후보
    const bestAaa = (pred: (id: string) => boolean) => [...aaaClub, ...aaClub].filter(id => free(id) && world.status[id].injury === null && recallWait(world, id) === 0 && pred(id))
      .reduce<string | null>((a, b) => (!a || up(b) > up(a) || (up(b) === up(a) && b < a) ? b : a), null)
    const lowP = mlbClub.filter(id => free(id) && isPitcher(world, id) && !world.status[id].rule5).reduce<string | null>((a, b) => (!a || ov(b) < ov(a) || (ov(b) === ov(a) && b < a) ? b : a), null)
    const targets = [...mlbClub.filter(id => free(id) && !isPitcher(world, id)).sort(byId), ...(lowP ? [lowP] : []),
      ...mlbClub.filter(id => free(id) && isPitcher(world, id) && world.status[id].rule5).sort(byId)] // 룰5 투수는 따로 본다: 최저 자리를 차지해 교체를 막지 않게
    let n = 0
    for (const m of targets) {
      if (n >= GM_SWAPS) break
      const pos = world.players[m].position
      const c = bestAaa(id => (pos === 'P' ? isPitcher(world, id) : world.players[id].position === pos))
      // 메이저에 있는 젊은 선수도 같은 나이 가산점을 받는다: 한쪽에만 주면 새로 올라온 유망주가 금세 다른 유망주에게 밀려 정착하지 못한다
      if (!c || up(c) < ov(m) + youthBonus(world.players[m].age) + swap) continue
      if (aaClub.includes(c) && !liftToAaa(world, t.id, c)) continue
      const st = world.status[m]
      if (st.rule5) {
        if (ov(c) >= ov(m) + swap + RULE5_MARGIN && returnRule5(world, m)) n++
        continue
      }
      const veteran = mayRefuse(st)
      if (!veteran && optionsLeft(st) > 0 && !optionLimitReached(world, m)) {
        exchangeMlbAaa(world, t.id, m, c); out.promoted.push(c); out.demoted.push(m); leanEvent(world, m, 'demote')
      } else if (veteran ? badlyPlaying(world, m) || ((optionsLeft(st) <= 0 || optionLimitReached(world, m)) && merit(world, c, 'MLB') >= merit(world, m, 'MLB') + dfaFor(m))
        : (optionsLeft(st) <= 0 || optionLimitReached(world, m)) && merit(world, c, 'MLB') >= merit(world, m, 'MLB') + dfaFor(m)) {
        out.promoted.push(dfa(world, t.id, m).replacement); out.dfa.push(m); leanEvent(world, m, 'demote')
      } else continue
      n++
    }
  }
  return out
}

/** AA 선수를 AAA로 올린다: AAA의 같은 종류(투수·야수) 최약체와 자리를 바꾼다(레벨 인원은 그대로). 바꿀 선수가 없으면 false */
function liftToAaa(world: World, teamId: string, id: string): boolean {
  const aaa = world.clubs[clubKey(teamId, 'AAA')], aa = world.clubs[clubKey(teamId, 'AA')], pitcher = isPitcher(world, id)
  const wait = new Set(world.waivers.map(w => w.id))
  const cands = aaa.filter(x => x !== world.me.playerId && !wait.has(x) && !world.status[x].rule5 && isPitcher(world, x) === pitcher)
  if (!cands.length) return false
  const low = cands.reduce((a, b) => (moveMerit(world, b) < moveMerit(world, a) || (moveMerit(world, b) === moveMerit(world, a) && b < a) ? b : a))
  aaa[aaa.indexOf(low)] = id; aa[aa.indexOf(id)] = low
  return true
}

/**
 * 비시즌 FA 영입. 풀을 시장 가치 순으로 보며, 무작위 순서의 구단 중 처음으로 (주당 한도·능력치 마진·예산이 맞는) 구단이 영입한다.
 * final이면 은퇴(고령·저능력)·마이너 흡수·풀 상한(FA_POOL_MAX) 정리까지 한다.
 */
export function runFreeAgency(world: World, o: { final?: boolean } = {}): { signed: { id: string; teamId: string; salaryK: number }[]; retired: string[]; absorbed: string[] } {
  const out = { signed: [] as { id: string; teamId: string; salaryK: number }[], retired: [] as string[], absorbed: [] as string[] }
  const ov = (id: string) => merit(world, id, 'MLB')
  const rng = worldRng(world)
  const teamIds = TEAMS.map(t => t.id).sort(byId)
  const count: Record<string, number> = {}
  const mv = new Map(world.freeAgents.map(id => [id, marketValue(world, id)]))
  const ranked = [...teamIds].sort((a, b) => teamStrength(world.players, world.clubs, a) - teamStrength(world.players, world.clubs, b) || byId(a, b))
  const strength01 = new Map(ranked.map((t, i) => [t, i / (ranked.length - 1)]))   // 구단 전력 순위(0 최약~1 최강)
  for (const f of [...world.freeAgents].sort((a, b) => mv.get(b)! - mv.get(a)! || byId(a, b))) {
    const order = [...teamIds]
    for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rng.next() * (i + 1)); [order[i], order[j]] = [order[j], order[i]] }
    // 영입할 수 있는 구단을 모두 모은 뒤 선수가 성향에 맞는 제안을 고른다(같은 점수면 무작위 순서가 앞선 구단)
    let best: { t: string; ask: number; years: number; score: number } | null = null
    const lean = leaningsOf(world, f), from = world.status[f].faFrom
    for (const t of order) {
      const sg = signOf(world, t)
      if ((count[t] ?? 0) >= sg.perWeek) continue
      const w = replaceable(world, t, world.players[f].position, 'MLB')
      const view = frontLens(world, t)
      if (!w || merit(world, f, 'MLB', view) + sg.age * (30 - world.players[f].age) / 10 < merit(world, w, 'MLB', view) + FA_SIGN_MARGIN + sg.margin + contextOf(world, t).margin + boostMargin(world, t, world.players[f].position)) continue
      const u = createRng(hashSeed(world.seed, 'ask', f, t, world.year)).next() * 2 - 1
      const qoFrom = world.status[f].qoFrom
      const ask = Math.max(MIN_SALARY_K, Math.round(mv.get(f)! * (1 + FA_ASK_SPREAD * u) * (qoFrom && qoFrom !== t ? QO_SIGN_DISCOUNT : 1)))
      if (ask > mv.get(f)! * (1 + sg.thrift)) continue
      if (payrollRoom(world, t) + payrollShare(world, t, w) < ask) continue   // 내보낼 선수가 총액에서 실제로 빠지는 몫만 더한다(일부를 상대 구단이 내는 연봉은 전액이 아니다)
      const years = 1 + Math.floor(createRng(hashSeed(world.seed, 'years', f, t, world.year)).next() * 5)
      const score = payScore(lean.pay, ask / mv.get(f)!, years) + (t === from ? LOYALTY_BONUS[lean.loyalty] : 0)
        + rivalScore(lean.rival, strength01.get(t)!, raceOf(world, t) === 'contend', merit(world, f, 'MLB', view) - merit(world, w, 'MLB', view))
      if (!best || score > best.score) best = { t, ask, years, score }
    }
    if (best) {
      signFreeAgent(world, best.t, f, { salaryK: best.ask, yearsLeft: best.years }, 'MLB')
      dealEvents(world, f, best.ask, best.years)
      count[best.t] = (count[best.t] ?? 0) + 1
      out.signed.push({ id: f, teamId: best.t, salaryK: best.ask })
    }
  }
  if (!o.final) return out
  const retire = (id: string) => { if (world.status[id]?.faExit && world.status[id].faFrom === world.me.teamId) farewellPlayer(world, id); world.freeAgents.splice(world.freeAgents.indexOf(id), 1); preserve(world, id); delete world.players[id]; delete world.status[id]; out.retired.push(id) }
  for (const id of [...world.freeAgents]) if (world.players[id].age >= FA_RETIRE_AGE || ov(id) < 35) retire(id)
  for (const id of world.freeAgents) leanEvent(world, id, 'faFail')   // 시장이 끝났는데 계약하지 못했다
  // 마이너 흡수: 더 나은 FA가 구단의 최저 선수를 밀어내고, 밀려난 선수가 풀에 남는다(풀 크기는 같고 질만 오른다)
  const best = [...world.freeAgents].sort((a, b) => ov(b) - ov(a) || byId(a, b))
  let cur = 0
  for (const f of best) {
    for (let k = 0; k < teamIds.length; k++) {
      const t = teamIds[(cur + k) % teamIds.length], w = replaceable(world, t, world.players[f].position)
      if (!w) continue
      const view = frontLens(world, t)
      if (merit(world, f, 'MLB', view) <= merit(world, w, 'MLB', view)) continue
      signFreeAgent(world, t, f, null); out.absorbed.push(f); cur = (cur + k + 1) % teamIds.length
      break
    }
  }
  out.retired.push(...trimPool(world))
  return out
}

/** FA 풀이 상한을 넘으면 약한 선수부터 은퇴시키고 그 id를 돌려준다 */
export function trimPool(world: World): string[] {
  const ov = (id: string) => merit(world, id, 'MLB')
  const out = [...world.freeAgents].sort((a, b) => ov(a) - ov(b) || byId(a, b)).slice(0, Math.max(0, world.freeAgents.length - FA_POOL_MAX))
  for (const id of out) { world.freeAgents.splice(world.freeAgents.indexOf(id), 1); preserve(world, id); delete world.players[id]; delete world.status[id] }
  return out
}
