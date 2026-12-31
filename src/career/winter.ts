/** 윈터리그 초청과 선수 구성. 초청받는 것은 메이저·AAA에서 메이저 풀타임이 아니었던 선수다 */
import { createRng, hashSeed } from '../sim/rng'
import type { Position } from '../sim/types'
import { LEAGUES, type WinterLeague } from './fall-leagues'
import { overall } from './overall'
import { statAt } from './perf'
import { WINTER } from './rules'
import { clubKey, type World } from './world'
import { TEAMS } from '../data/teams'

/** 올해 메이저에서 풀타임을 뛰었는가 */
function regular(world: World, id: string): boolean {
  const s = statAt(world, id, 'MLB')
  return !!s && (world.players[id].position === 'P' ? s.pitch.outs >= WINTER.mlbOuts : s.bat.pa >= WINTER.mlbPa)
}

/** 내가 받는 초청. 대상이 아니면 null, 구단이 막으면 blocked에 이유 */
export function winterInvite(world: World): { league: WinterLeague; blocked: string | null } | null {
  const me = world.me, id = me.playerId, p = world.players[id]
  if (me.retired || me.freeAgent || (me.level !== 'MLB' && me.level !== 'AAA') || regular(world, id)) return null
  const outs = (['MLB', 'AAA', 'AA'] as const).reduce((a, l) => a + (statAt(world, id, l)?.pitch.outs ?? 0), 0)
  const blocked = world.status[id].injury ? '아직 낫지 않은 부상'
    : me.longInjury === world.year ? '올해의 긴 부상'
    : p.position === 'P' && outs >= WINTER.blockOuts ? '올해 많이 던진 어깨' : null
  return { league: p.nationality === 'VEN' ? 'ven' : 'dom', blocked }
}

/** 팀마다의 선수. 자리별로 고르게 나누고, 그 리그의 나라 선수를 먼저 뽑는다. 월드 난수를 쓰지 않는다 */
export function selectWinter(world: World, league: WinterLeague): { rosters: string[][]; mine: number } {
  const n = LEAGUES[league].teams.length, me = world.players[world.me.playerId], home = league === 'ven' ? 'VEN' : 'DOM'
  const mine = Math.floor(createRng(hashSeed(world.seed, 'winter', world.year)).next() * n)
  const value = (id: string) => overall(world.players[id]) + (world.players[id].nationality === home ? WINTER.homeBonus : 0)
  const pool = TEAMS.flatMap(t => (['MLB', 'AAA'] as const).flatMap(l => world.clubs[clubKey(t.id, l)]))
    .filter(id => id !== me.id && !world.status[id].injury && !world.status[id].il && !regular(world, id))
    .map(id => ({ id, v: value(id), pos: world.players[id].position }))
    .sort((a, b) => b.v - a.v || (a.id < b.id ? -1 : 1))
  const rosters: string[][] = Array.from({ length: n }, () => [])
  rosters[mine].push(me.id)
  for (const [pos, count] of Object.entries(WINTER.roster) as [Position, number][]) {
    const need = rosters.map((_, t) => (t === mine && me.position === pos ? count - 1 : count))
    const picks = pool.filter(x => x.pos === pos)
    // 뱀 순서로 한 명씩: 앞 팀만 좋은 선수를 가져가지 않게 한다
    let at = 0
    for (let round = 0; round < count; round++) for (let i = 0; i < n; i++) {
      const t = round % 2 ? n - 1 - i : i
      if (need[t] > round && at < picks.length) rosters[t].push(picks[at++].id)
    }
  }
  return { rosters, mine }
}
