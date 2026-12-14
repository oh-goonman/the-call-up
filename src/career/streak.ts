import { createRng, hashSeed, randInt } from '../sim/rng'
import { rotationOf } from './lineup'
import { STREAK } from './rules'
import type { PlayerStatus, World } from './world'

/** 지금 능력치에 더하는 값. 끝 무렵 3분의 1 동안 0 쪽으로 줄어든다. */
export function streakOf(st: Pick<PlayerStatus, 'streak'>): number {
  const s = st.streak
  return s ? Math.sign(s.d) * Math.ceil(Math.abs(s.d) * Math.min(1, (3 * s.left) / s.total)) : 0
}

export function shortenStreak(st: PlayerStatus): void {
  if (st.streak && --st.streak.left <= 0) delete st.streak
}

/** 하루치. 구단에 속한 모든 선수의 흐름을 줄이거나 새로 시작한다. 월드 RNG를 쓰지 않는다. */
export function tickStreaks(world: World): void {
  const rng = createRng(hashSeed(world.seed, 'streak', world.year, world.dayIndex))
  for (const ids of Object.values(world.clubs)) {
    const starters = new Set(rotationOf(world, ids).map(p => p.id))
    for (const id of ids) {
      const st = world.status[id]
      if (st.streak) { shortenStreak(st); continue }
      const rule = STREAK[world.players[id].position !== 'P' ? 'bat' : starters.has(id) ? 'sp' : 'rp']
      if (rng.next() >= rule.p) continue
      const total = randInt(rng, rule.days[0], rule.days[1]), power = randInt(rng, rule.power[0], rule.power[1])
      st.streak = { d: rng.next() < 0.5 ? power : -power, left: total, total }
    }
  }
}
