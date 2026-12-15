import { createRng, hashSeed } from '../sim/rng'
import type { GameResult } from '../sim/game'
import { rotationOf } from './lineup'
import { FORM } from './rules'
import type { PlayerStatus, World } from './world'

const clamp = (x: number) => Math.min(FORM.max, Math.max(-FORM.max, x))

/** 타격감·투구감으로 지금 능력치에 더하는 값 */
export const streakOf = (st: Pick<PlayerStatus, 'form'>): number =>
  Math.abs(st.form ?? 0) < FORM.show ? 0 : Math.trunc(st.form!)

/** 부진 중의 휴식 */
export function easeSlump(st: PlayerStatus): void {
  if (st.form !== undefined && st.form < 0) st.form *= FORM.rest
}

/** 경기 결과를 그 선수의 평소 성적과 견줘 흐름을 올리거나 내린다. 이 경기를 시즌 기록에 더하기 전에 부른다 */
export function updateForm(world: World, result: Pick<GameResult, 'batting' | 'pitching'>, starters: Set<string>): void {
  const move = (id: string, surprise: number, gain: number) => {
    const st = world.status[id]
    const tired = surprise > 0 && st.fatigue >= FORM.tired ? 0.5 : 1
    st.form = clamp((st.form ?? 0) + surprise * gain * tired)
  }
  for (const [id, l] of Object.entries(result.batting)) {
    const s = world.stats[id]?.bat
    if (!s || s.pa < FORM.minSample) continue
    const bases = (x: typeof l) => x.h + x.d + 2 * x.t + 3 * x.hr + x.bb + x.hbp
    move(id, bases(l) - (bases(s) / s.pa) * l.pa, FORM.gain.bat)
  }
  for (const [id, l] of Object.entries(result.pitching)) {
    const s = world.stats[id]?.pitch
    if (!s || s.bf < FORM.minSample) continue
    const given = (x: typeof l) => x.h + 3 * x.hr + x.bb + x.hbp
    move(id, (given(s) / s.bf) * l.bf - given(l), FORM.gain[starters.has(id) ? 'sp' : 'rp'])
  }
}

/** 하루치. 흐름은 0 쪽으로 식고, 가끔은 까닭 없이 감이 오거나 빠진다. 월드 RNG를 쓰지 않는다 */
export function tickForm(world: World): void {
  const rng = createRng(hashSeed(world.seed, 'form', world.year, world.dayIndex))
  for (const ids of Object.values(world.clubs)) {
    const starters = new Set(rotationOf(world, ids).map(p => p.id))
    for (const id of ids) {
      const st = world.status[id]
      let form = (st.form ?? 0) * FORM.keep[world.players[id].position !== 'P' ? 'bat' : starters.has(id) ? 'sp' : 'rp']
      if (rng.next() < FORM.luck.p) form = clamp(form + (rng.next() < 0.5 ? FORM.luck.size : -FORM.luck.size))
      if (Math.abs(form) < 0.1) delete st.form
      else st.form = form
    }
  }
}
