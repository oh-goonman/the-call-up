import { LEVELS, TEAMS } from '../data/teams'
import { retarget } from './my-contract'
import { overall } from './overall'
import { addToForty, canSendDown, removeFromForty } from './roster'
import { RULE5_MARGIN, RULE5_YEARS_OLD, RULE5_YEARS_YOUNG, RULE5_YOUNG_AGE } from './rules'
import { clubKey, clubOf, offForty, type World } from './world'

export function rule5Eligible(world: World, id: string): boolean {
  if (!offForty(world, id)) return false
  const n = world.status[id].proSeasons
  return n >= (world.players[id].age - n <= RULE5_YOUNG_AGE ? RULE5_YEARS_YOUNG : RULE5_YEARS_OLD)
}

/** 자격자(IL·웨이버 대기·FA나 은퇴한 내 선수 제외), overall 내림차순(동률 id). */
function candidates(world: World, ids: string[]): string[] {
  const wait = new Set(world.waivers.map(w => w.id)), me = world.me
  const ov = (id: string) => overall(world.players[id])
  return ids.filter(id => !wait.has(id) && world.status[id].il === null && !(id === me.playerId && (me.freeAgent || me.retired)) && rule5Eligible(world, id))
    .sort((a, b) => ov(b) - ov(a) || (a < b ? -1 : 1))
}

/** 구단마다 40인의 MLB 밖 최저 선수(내 선수 제외)보다 나은 자격자를 40인에 넣는다. */
export function protectProspects(world: World): void {
  for (const t of TEAMS) {
    const mlb = new Set(world.clubs[clubKey(t.id, 'MLB')])
    for (const id of candidates(world, LEVELS.flatMap(lv => world.clubs[clubKey(t.id, lv)]))) {
      const others = world.forty[t.id].filter(x => !mlb.has(x) && x !== world.me.playerId)
      if (others.length && overall(world.players[id]) > Math.min(...others.map(x => overall(world.players[x])))) addToForty(world, t.id, id)
    }
  }
}

/** 지명 순서대로 팀당 1명. 뽑힌 선수는 지명 팀 MLB로, 밀린 선수는 그 팀 AAA로, 밀린 AAA 선수는 원소속의 빈자리로 간다. */
export function runRule5(world: World): { id: string; from: string; to: string }[] {
  const picks: { id: string; from: string; to: string }[] = []
  const me = world.me, wait = new Set(world.waivers.map(w => w.id))
  const ov = (id: string) => overall(world.players[id])
  const pool = candidates(world, Object.values(world.clubs).flat())
  for (const to of world.draftOrder) {
    const mlb = world.clubs[clubKey(to, 'MLB')], aaa = world.clubs[clubKey(to, 'AAA')]
    for (const id of pool) {
      const from = clubOf(world, id).split(':')[0]
      if (from === to) continue
      const pos = world.players[id].position
      const lowest = (club: string[], ok: (x: string) => boolean): string | undefined =>
        club.filter(x => world.players[x].position === pos && x !== me.playerId && world.status[x].il === null && ok(x))
          .sort((a, b) => ov(a) - ov(b) || (a < b ? -1 : 1))[0]
      const m = lowest(mlb, x => !world.status[x].rule5 && canSendDown(world, x).ok)
      const q = lowest(aaa, x => !wait.has(x))
      if (!m || !q || ov(id) < ov(m) - RULE5_MARGIN) continue
      const old = world.clubs[clubOf(world, id)]
      old[old.indexOf(id)] = q; mlb[mlb.indexOf(m)] = id; aaa[aaa.indexOf(q)] = m
      removeFromForty(world, to, q) // 먼저 빼야 꽉 찬 40인에서 다른 선수가 밀려나지 않는다
      addToForty(world, to, id)
      world.status[id].rule5 = { from }
      if (id === me.playerId) {
        me.teamId = to; me.level = 'MLB'; me.teamSince = world.year + 1
        me.pendingTrade = me.pendingConsent = me.pendingOffer = null
        retarget(world)
      }
      pool.splice(pool.indexOf(id), 1)
      picks.push({ id, from, to })
      break
    }
  }
  return picks
}
