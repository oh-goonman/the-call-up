import { futureMerit as merit } from './perf'
import { frontLens } from './lens'
import { minorContractOf } from './minor-contract'
import { aflBonus } from './afl'
import { LEVELS, TEAMS, teamDisplayName } from '../data/teams'
import { retarget } from './my-contract'
import { addToForty, bestMinor, canSendDown, removeFromForty } from './roster'
import { byId } from '../util'
import { mlbPct } from './standings'
import { prospectOf } from './front-prospect'
import { CLAIM_MARGIN, RULE5_MINOR_PICKS, RULE5_RESERVE, RULE5_YEARS_OLD, RULE5_YEARS_YOUNG, RULE5_YOUNG_AGE } from './rules'
import { addNews, clubKey, clubOf, offForty, type World } from './world'
import { refsOf } from './news'
import { welcomePlayer } from './club-news'

export function rule5Eligible(world: World, id: string): boolean {
  if (!offForty(world, id)) return false
  const n = world.status[id].proSeasons
  return n >= (minorContractOf(world, id).entryAge <= RULE5_YOUNG_AGE ? RULE5_YEARS_YOUNG : RULE5_YEARS_OLD)
}

/** 자격자(IL·웨이버 대기·FA나 은퇴한 내 선수 제외), 평가(merit) 내림차순(동률 id). */
function candidates(world: World, ids: string[]): string[] {
  const wait = new Set(world.waivers.map(w => w.id)), me = world.me
  const found = ids.filter(id => !wait.has(id) && world.status[id].il === null && !(id === me.playerId && (me.freeAgent || me.retired)) && rule5Eligible(world, id))
  const ov = new Map(found.map(id => [id, merit(world, id, 'MLB')]))
  return found.sort((a, b) => ov.get(b)! - ov.get(a)! || byId(a, b))
}

/** 구단마다 40인의 MLB 밖 최저 선수(내 선수 제외)보다 나은 자격자를 40인에 넣는다. */
export function protectProspects(world: World): void {
  for (const t of TEAMS) {
    const mlb = new Set(world.clubs[clubKey(t.id, 'MLB')])
    for (const id of candidates(world, LEVELS.flatMap(lv => world.clubs[clubKey(t.id, lv)]))) {
      const others = world.forty[t.id].filter(x => !mlb.has(x) && x !== world.me.playerId)
      if (others.length && merit(world, id, 'MLB') + (id === world.me.playerId ? aflBonus(world) : 0) + prospectOf(world, t.id).protect > Math.min(...others.map(x => merit(world, x, 'MLB')))) addToForty(world, t.id, id)
    }
  }
}

/** 지명 순서대로 팀당 1명. 뽑힌 선수는 지명 팀 MLB로, 밀린 선수는 그 팀 AAA로, 밀린 AAA 선수는 원소속의 빈자리로 간다. */
export function runRule5(world: World): { id: string; from: string; to: string }[] {
  const picks: { id: string; from: string; to: string }[] = []
  const me = world.me, wait = new Set(world.waivers.map(w => w.id))
  // 내 선택(마이너 FA 등)을 기다리는 동안에는 나를 지명하지 않는다
  const pool = candidates(world, Object.values(world.clubs).flat()).filter(id => !(id === me.playerId && me.choice))
  for (const to of world.draftOrder) {
    const view = frontLens(world, to), ov = (id: string) => merit(world, id, 'MLB', view) // 지명하는 구단의 눈
    const mlb = world.clubs[clubKey(to, 'MLB')], aaa = world.clubs[clubKey(to, 'AAA')]
    for (const id of [...pool].sort((a, b) => ov(b) - ov(a) || (a < b ? -1 : 1))) {
      const from = clubOf(world, id).split(':')[0]
      if (from === to) continue
      const pos = world.players[id].position
      const lowest = (club: string[], ok: (x: string) => boolean): string | undefined =>
        club.filter(x => world.players[x].position === pos && x !== me.playerId && world.status[x].il === null && ok(x))
          .sort((a, b) => ov(a) - ov(b) || (a < b ? -1 : 1))[0]
      const m = lowest(mlb, x => !world.status[x].rule5 && canSendDown(world, x).ok)
      const q = lowest(aaa, x => !wait.has(x))
      if (!m || !q || ov(id) < ov(m)) continue
      // 슬롯 교환 전에: q를 빼고 넣어야 꽉 찬 40인에서 AAA로 갈 m이 밀려나지 않는다
      removeFromForty(world, to, q)
      addToForty(world, to, id)
      const old = world.clubs[clubOf(world, id)]
      old[old.indexOf(id)] = q; mlb[mlb.indexOf(m)] = id; aaa[aaa.indexOf(q)] = m
      world.status[id].rule5 = { from }
      if (id === me.playerId) {
        me.teamId = to; me.level = 'MLB'; me.teamSince = world.year + 1
        me.pendingTrade = me.pendingConsent = me.pendingOffer = null
        retarget(world)
        welcomePlayer(world, id, '룰5')
      }
      // 내가 얽힌 지명은 호출하는 쪽(noteRule5)이 알린다
      if (id !== me.playerId && from !== me.teamId && to !== me.teamId) addNews(world, `룰5 지명: ${teamDisplayName(from, 'MLB')} → ${teamDisplayName(to,
        'MLB')} — ${world.players[id].name}`, 'transfer', false, { tag: '룰5 지명', refs: refsOf(world, [id]) })
      for (const x of [id, q, m]) { const i = pool.indexOf(x); if (i >= 0) pool.splice(i, 1) } // 밀려 옮긴 선수는 이번에 다시 뽑지 않는다
      picks.push({ id, from, to })
      if (to === me.teamId && id !== me.playerId) welcomePlayer(world, id, '룰5')
      break
    }
  }
  return picks
}

/**
 * 마이너 단계: 구단마다 40인 밖 자격자 중 평가 상위 RULE5_RESERVE명을 보호하고, 나머지를 지명 순서대로 두 바퀴 뽑는다.
 * 지명 구단의 룰5 자격자 중 같은 포지션 최저 선수(40인 밖)보다 나을 때만 뽑고, 두 선수가 자리를 맞바꾼다. 40인과 돌려보낼 의무는 없다.
 * 내 선수만 지명 구단의 AAA로 간다(AAA의 같은 포지션 최저 선수가 그 최저 선수의 자리로 내려간다). 다른 구단 마이너는 개막 때 다시 나누지 않아 AI 선수는 AAA에 앉히지 않는다.
 * rank는 원소속 자격자 안의 평가 순위다.
 */
export function runMinorRule5(world: World): { id: string; from: string; to: string; rank: number }[] {
  const me = world.me, wait = new Set(world.waivers.map(w => w.id))
  const value = (id: string) => merit(world, id, 'MLB') + (id === me.playerId ? aflBonus(world) : 0)
  const rank = new Map<string, number>(), origin = new Map<string, string>()
  for (const t of TEAMS) {
    candidates(world, LEVELS.flatMap(lv => world.clubs[clubKey(t.id, lv)])).map(id => ({ id, v: value(id) }))
      .sort((a, b) => b.v - a.v || byId(a.id, b.id)).forEach(({ id }, i) => {
        if (i >= RULE5_RESERVE && !(id === me.playerId && me.choice)) { rank.set(id, i + 1); origin.set(id, t.id) }
      })
  }
  const picks: { id: string; from: string; to: string; rank: number }[] = [], lost = new Map<string, number>(), moved = new Set<string>()
  const views = new Map(world.draftOrder.map(to => {
    const view = frontLens(world, to)
    return [to, new Map([...origin.keys()].map(id => [id, merit(world, id, 'MLB', view)]))]
  }))
  for (let round = 0; round < RULE5_MINOR_PICKS; round++) for (const to of world.draftOrder) {
    const seen = views.get(to)!, view = frontLens(world, to), aaa = world.clubs[clubKey(to, 'AAA')]
    const free = (x: string) => x !== me.playerId && !moved.has(x) && !wait.has(x) && world.status[x].il === null
    const ranked = (ids: string[]) => ids.filter(free).map(x => ({ x, v: merit(world, x, 'MLB', view), pos: world.players[x].position })).sort((a, b) => a.v - b.v || byId(a.x, b.x))
    const spare = ranked(LEVELS.flatMap(lv => world.clubs[clubKey(to, lv)]).filter(x => rule5Eligible(world, x)))
    const pool = [...origin].filter(([id, from]) => from !== to && !moved.has(id) && (lost.get(from) ?? 0) < RULE5_MINOR_PICKS)
      .sort(([a], [b]) => seen.get(b)! - seen.get(a)! || byId(a, b))
    for (const [id, from] of pool) {
      const q = spare.find(s => s.pos === world.players[id].position)
      if (!q || seen.get(id)! <= q.v) continue
      const old = world.clubs[clubOf(world, id)], slot = world.clubs[clubOf(world, q.x)]
      const down = id !== me.playerId || slot === aaa ? q.x : ranked(aaa).find(s => s.pos === q.pos)?.x
      if (!down) continue
      const at = old.indexOf(id), i = slot.indexOf(q.x)
      old[at] = q.x
      if (down === q.x) slot[i] = id
      else { aaa[aaa.indexOf(down)] = id; slot[i] = down }
      moved.add(id); moved.add(q.x); moved.add(down); lost.set(from, (lost.get(from) ?? 0) + 1)
      if (id === me.playerId) {
        me.teamId = to; me.level = 'AAA'; me.teamSince = world.year + 1
        me.pendingTrade = me.pendingConsent = me.pendingOffer = null
        retarget(world)
        welcomePlayer(world, id, '룰5')
      } else if (from !== me.teamId && to !== me.teamId) addNews(world, `룰5 지명(마이너 단계): ${teamDisplayName(from, 'MLB')} → ${teamDisplayName(to, 'MLB')} — ${world.players[id].name}`, 'transfer', false, { tag: '룰5 지명', refs: refsOf(world, [id]) })
      picks.push({ id, from, to, rank: rank.get(id)! })
      if (to === me.teamId && id !== me.playerId) welcomePlayer(world, id, '룰5')
      break
    }
  }
  return picks
}

/** 돌려보내기 전의 웨이버: 승률 낮은 팀부터, 메이저에서 쓸 만하면 룰5 의무째 데려간다. 밀린 선수는 AAA로, 그 팀 AAA 선수는 내보낸 팀으로 간다 */
function claimRule5(world: World, id: string): boolean {
  const from = world.status[id].rule5!.from, to = clubOf(world, id).split(':')[0], me = world.me
  const pos = world.players[id].position, wait = new Set(world.waivers.map(w => w.id))
  const mlb = world.clubs[clubKey(to, 'MLB')], aaa = world.clubs[clubKey(to, 'AAA')]
  const up = bestMinor(world, to, pos === 'P', pos, true)
  if (!mlb.includes(id) || !up) return false
  const teams = TEAMS.map(t => t.id).filter(t => t !== from && t !== to).sort((a, b) => mlbPct(world, a) - mlbPct(world, b) || byId(a, b))
  for (const t of teams) {
    const view = frontLens(world, t), ov = (x: string) => merit(world, x, 'MLB', view)
    const lowest = (club: string[], ok: (x: string) => boolean) => club.filter(x => world.players[x].position === pos && x !== me.playerId && world.status[x].il === null && ok(x))
      .sort((a, b) => ov(a) - ov(b) || byId(a, b))[0]
    const theirs = world.clubs[clubKey(t, 'MLB')], farm = world.clubs[clubKey(t, 'AAA')]
    const m = lowest(theirs, x => !world.status[x].rule5 && canSendDown(world, x).ok), q = lowest(farm, x => !wait.has(x))
    if (!m || !q || ov(id) < ov(m) + CLAIM_MARGIN) continue
    removeFromForty(world, to, id); removeFromForty(world, t, q)
    addToForty(world, to, up.id); addToForty(world, t, id)
    mlb[mlb.indexOf(id)] = up.id; aaa[aaa.indexOf(up.id)] = q
    theirs[theirs.indexOf(m)] = id; farm[farm.indexOf(q)] = m
    if (id === me.playerId) {
      me.teamId = t; me.teamSince = world.year + (world.phase === 'offseason' ? 1 : 0)
      me.pendingTrade = me.pendingConsent = me.pendingOffer = null
      retarget(world)
    } else addNews(world, `룰5 웨이버: ${teamDisplayName(to, 'MLB')} → ${teamDisplayName(t, 'MLB')} — ${world.players[id].name}`, 'transfer', false, { tag: '룰5 지명', refs: refsOf(world, [id]) })
    return true
  }
  return false
}

/** 룰5 선수를 원소속 AAA로 돌려보낸다: 지금 팀은 AAA 선수를 올리고, 원소속의 AAA 최저 선수가 그 자리로 온다. 바꿀 선수가 없으면 false. */
export function returnRule5(world: World, id: string): boolean {
  const st = world.status[id]
  if (!st.rule5 || st.il) return false
  if (claimRule5(world, id)) return true
  const from = st.rule5.from, to = clubOf(world, id).split(':')[0], me = world.me
  const mlb = world.clubs[clubKey(to, 'MLB')], aaa = world.clubs[clubKey(to, 'AAA')], home = world.clubs[clubKey(from, 'AAA')]
  const pos = world.players[id].position, pitcher = pos === 'P', wait = new Set(world.waivers.map(w => w.id))
  const up = bestMinor(world, to, pitcher, pos, true)
  const same = home.filter(x => (world.players[x].position === 'P') === pitcher && x !== me.playerId && !wait.has(x) && world.status[x].il === null)
    .sort((a, b) => Number(world.players[a].position !== pos) - Number(world.players[b].position !== pos)
      || merit(world, a) - merit(world, b) || (a < b ? -1 : 1))
  const x = same[0]
  if (!mlb.includes(id) || !up || !x) return false
  removeFromForty(world, to, id); removeFromForty(world, from, x)
  addToForty(world, to, up.id)
  mlb[mlb.indexOf(id)] = up.id; aaa[aaa.indexOf(up.id)] = x; home[home.indexOf(x)] = id
  delete st.rule5
  if (id === me.playerId) {
    me.teamId = from; me.level = 'AAA'; me.teamSince = world.year + (world.phase === 'offseason' ? 1 : 0)
    me.pendingTrade = me.pendingConsent = me.pendingOffer = null
    retarget(world)
  }
  return true
}
