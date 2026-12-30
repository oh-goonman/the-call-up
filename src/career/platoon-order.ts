import { platoonDelta } from '../sim/platoon'
import type { LineupSpot, TeamGameSide } from '../sim/game'
import { canPlayAt } from '../sim/game'
import type { Player } from '../sim/types'
import { hitterValue } from './overall'
import { managerOf } from './staff'
import { styleStrength } from './level-goals'
import { levelOf } from './perf'
import { createRng, hashSeed } from '../sim/rng'
import { restReason, usageOn } from './lineup'
import { clubKey } from './world'
import type { World } from './world'

/**
 * 상대 선발이 정해진 뒤(두 팀의 라인업이 다 나온 뒤) 감독이 하는 상성 조정.
 * 분업형·분석형 감독은 상대 선발에게 크게 불리한 주전을 같은 자리를 볼 수 있는 벤치 선수로 시작부터 바꾸고(플래툰),
 * 7~8번(분석형은 6~8번) 안에서 상성이 좋은 타자를 앞에 둔다. 전통형 감독은 보지 않는다.
 * 내 선수는 건드리지 않는다(아침에 알린 선발 여부와 타순이 달라지지 않게).
 */
const PLATOON_START = { specialist: { gain: 7, max: 1 }, analytic: { gain: 5, max: 2 } } as const
const REORDER = { specialist: [6, 7], analytic: [5, 6, 7] } as const

const value = (p: Player, pitcher: Player, weight: number) => hitterValue(p) + weight * platoonDelta(p, pitcher)

/** 내 선수를 이 조정에 넣을 때의 안전 조건: 빼는 것은 요청으로 선발이 정해진 날이 아닐 때, 넣는 것은 쉬거나 다친 날이 아닐 때 */
function myGuard(world: World, side: TeamGameSide, day: number): { out: boolean; in: boolean } {
  const me = world.players[world.me.playerId], ids = world.clubs[clubKey(side.teamId, world.me.level)] ?? []
  const use = usageOn(world, ids, side.teamId, day)
  const healthy = world.status[me.id].injury === null && world.status[me.id].il === null
  return {
    out: !use.start,
    in: healthy && !use.sit && restReason(world, ids, me, day) === null,
  }
}

export function adjustForStarter(world: World, side: TeamGameSide, oppStarter: Player, o: { me?: number } = {}): TeamGameSide {
  const level = levelOf(world, side.lineup[0].player.id), m = managerOf(world, side.teamId, level).style
  const guard = o.me !== undefined ? myGuard(world, side, o.me) : { out: false, in: false }
  const myId = world.me.playerId, skipOut = guard.out ? '' : myId, skipIn = guard.in ? '' : myId
  const bench = m.bench, ord = m.order
  if (bench === 'classic' && ord === 'classic') return side
  // 낮은 레벨일수록 감독 성향(상성 조정)이 덜 드러난다
  const strength = styleStrength(world, level)
  if (strength < 1 && createRng(hashSeed(world.seed, 'style', side.teamId, level, world.year, world.dayIndex)).next() >= strength) return side
  let lineup = [...side.lineup], benchPl = [...side.bench]
  if (bench !== 'classic') {
    const k = PLATOON_START[bench], w = bench === 'analytic' ? 1 : 0.6
    let swaps = 0
    const cand = lineup.map((s, i) => ({ s, i })).filter(x => x.s.player.id !== skipOut && x.s.position !== 'DH' && !x.s.keep)
      .map(x => {
        const best = benchPl.filter(b => b.id !== skipIn && canPlayAt(b, x.s.position)).sort((a, b) => value(b, oppStarter, w) - value(a, oppStarter, w))[0]
        return { ...x, best, gain: best ? value(best, oppStarter, w) - value(x.s.player, oppStarter, w) : -1 }
      }).filter(x => x.best && x.gain >= k.gain).sort((a, b) => b.gain - a.gain)
    for (const x of cand) {
      if (swaps >= k.max || !benchPl.includes(x.best)) continue
      benchPl = benchPl.filter(b => b !== x.best).concat(x.s.player)
      lineup[x.i] = { player: x.best, position: x.s.position }
      swaps++
    }
  }
  if (ord !== 'classic') {
    const idx = REORDER[ord].filter(i => lineup[i] && lineup[i].player.id !== (guard.out && guard.in ? '' : myId))
    const w = ord === 'analytic' ? 1 : 0.6
    const sorted = [...idx].map(i => lineup[i]).sort((a, b) => value(b.player, oppStarter, w) - value(a.player, oppStarter, w))
    const next: LineupSpot[] = [...lineup]
    idx.forEach((i, n) => { next[i] = sorted[n] })
    lineup = next
  }
  return { ...side, lineup, bench: benchPl }
}
