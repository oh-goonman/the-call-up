import { TEAMS } from '../data/teams'
import { leanEvent } from './leanings'
import { marketValue } from './market'
import { overall } from './overall'
import { perfBonus } from './perf'
import { clubKey, type World } from './world'

/**
 * 시즌이 끝날 때 AI 메이저 선수마다 올해와 지난해를 견줘 성향 사건을 낸다(주전 확보·탈락, 기용 불만, 성적·시장 가치 급변, 핵심 선수·정상급 성장).
 * 비교할 지난해 값은 선수 상태의 `trk`에 줄여 담는다(r 우승 횟수, s 주전, b 연속 벤치, m 시장 가치, p 성적×10, e 정상급, c 구단 핵심).
 */
export const STARTER_SHARE = 0.6            // 야수가 팀 경기의 이만큼 이상 선발이면 주전
export const SP_SHARE = 0.12                // 투수가 팀 경기의 이만큼 이상 선발 등판하면 선발 투수
export const VALUE_UP = 1.4, VALUE_DOWN = 0.65   // 시장 가치가 지난해의 몇 배 이상·이하면 급변
export const PERF_SURGE = 2.5               // 성적 보정(−4~4)이 지난해보다 이만큼 오르면 급상승. 장기 부진은 이 값만큼 나쁜 해가 두 해 이어질 때
export const ELITE_SHARE = 0.1              // 메이저 선수 중 능력 상위 이만큼이면 정상급
export const CORE_SIZE = 3                  // 팀에서 능력이 가장 높은 이만큼이 구단 핵심

type Trk = NonNullable<import('./world').PlayerStatus['trk']>
const keep = (t: Trk): Trk | undefined => {
  const out: Trk = {}
  if (t.r) out.r = t.r; if (t.s) out.s = 1; if (t.b) out.b = t.b; if (t.m) out.m = t.m; if (t.p) out.p = t.p; if (t.e) out.e = 1; if (t.c) out.c = 1
  return Object.keys(out).length ? out : undefined
}

export function seasonLean(world: World): void {
  const all = TEAMS.flatMap(t => world.clubs[clubKey(t.id, 'MLB')])
  const ovs = all.map(id => overall(world.players[id])).sort((a, b) => b - a)
  const eliteAt = ovs[Math.floor(ovs.length * ELITE_SHARE)] ?? Infinity
  const median = [...ovs].reverse()[Math.floor(ovs.length / 2)] ?? 0
  for (const t of TEAMS) {
    const s = world.standings[clubKey(t.id, 'MLB')], g = s.w + s.l
    if (g === 0) continue
    const ids = world.clubs[clubKey(t.id, 'MLB')]
    const core = new Set([...ids].sort((a, b) => overall(world.players[b]) - overall(world.players[a]) || (a < b ? -1 : 1)).slice(0, CORE_SIZE))
    for (const id of ids) {
      const st = world.status[id], p = world.players[id]
      if (id === world.me.playerId || !st) continue
      const prev: Trk = st.trk ?? {}, now: Trk = { r: prev.r }
      const pitcher = p.position === 'P', gs = world.stats[id]?.gs ?? 0, ov = overall(p)
      const starter = pitcher ? gs >= g * SP_SHARE : gs >= g * STARTER_SHARE
      if (starter) now.s = 1
      if (starter && !prev.s) leanEvent(world, id, 'wonStarting')
      if (!starter && prev.s) leanEvent(world, id, pitcher ? 'roleDown' : 'lostStarting')
      // 평균 근처 이상인데 주전이 못 된다: 두 해 이어지면 기용 불만
      if (!starter && !pitcher && ov >= median - 3) { now.b = (prev.b ?? 0) + 1; if (now.b >= 2) leanEvent(world, id, 'unhappy') }
      const mv = marketValue(world, id)
      if (prev.m) { if (mv >= prev.m * VALUE_UP) leanEvent(world, id, 'valueUp'); else if (mv <= prev.m * VALUE_DOWN) leanEvent(world, id, 'valueDown') }
      now.m = Math.round(mv)
      const perf = perfBonus(world, id)
      now.p = Math.round(perf * 10) || undefined
      if (prev.p !== undefined && perf * 10 - prev.p >= PERF_SURGE * 10) leanEvent(world, id, 'surge')
      if (perf <= -PERF_SURGE && (prev.p ?? 0) <= -PERF_SURGE * 10) leanEvent(world, id, 'slump')
      if (ov >= eliteAt) { now.e = 1; if (!prev.e) leanEvent(world, id, 'rise') }
      if (core.has(id)) { now.c = 1; if (!prev.c) leanEvent(world, id, 'core') }
      const k = keep(now)
      if (k) st.trk = k; else delete st.trk
    }
  }
}

/** 우승한 팀의 선수는 우승 횟수가 늘고, 첫 우승·다수 우승 사건이 난다 */
export function crownChampion(world: World, teamId: string): void {
  for (const id of world.clubs[clubKey(teamId, 'MLB')]) {
    const st = world.status[id]
    if (id === world.me.playerId || !st) continue
    const r = (st.trk?.r ?? 0) + 1
    st.trk = { ...st.trk, r }
    if (r === 1) leanEvent(world, id, 'firstTitle')
    if (r === MANY_TITLES) leanEvent(world, id, 'manyTitles')
  }
}
export const MANY_TITLES = 3

