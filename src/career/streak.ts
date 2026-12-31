import { createRng, hashSeed } from '../sim/rng'
import type { GameResult } from '../sim/game'
import { rotationOf } from './lineup'
import { FORM } from './rules'
import { mentalOf } from './style'
import type { PlayerStatus, World } from './world'

const clamp = (x: number) => Math.min(FORM.max, Math.max(-FORM.max, x))

/** 자신감으로 지금 능력치에 더하는 값 */
export const streakOf = (st: Pick<PlayerStatus, 'form'>): number =>
  Math.abs(st.form ?? 0) < FORM.show ? 0 : Math.trunc(st.form!)

/** 깊은 부진은 들어가는 선과 벗어나는 선이 다르다: 경계에서 한 경기로 풀리지 않게 */
function markDeep(st: PlayerStatus): void {
  if ((st.form ?? 0) <= FORM.deep.enter) st.deep = true
  else if ((st.form ?? 0) > FORM.deep.leave) delete st.deep
}

/** 한 번에 움직이는 폭: 내려갈 때와 부진에서 올라올 때는 상한이 있다 */
const stepped = (form: number, delta: number): number =>
  clamp(form + (delta < 0 ? Math.max(delta, -FORM.step.down) : form < 0 ? Math.min(delta, FORM.step.recover) : delta))

/** 부진 중의 휴식 */
export function easeSlump(st: PlayerStatus, power = 1): void {
  if (st.form !== undefined && st.form < 0) st.form *= FORM.rest ** power
  markDeep(st)
}

/** 경기 결과를 그 선수의 평소 성적과 견줘 흐름을 올리거나 내린다. 이 경기를 시즌 기록에 더하기 전에 부른다 */
export function updateForm(world: World, result: Pick<GameResult, 'batting' | 'pitching'>, starters: Set<string>): void {
  const move = (id: string, surprise: number, gain: number) => {
    const st = world.status[id]
    const tired = surprise > 0 && st.fatigue >= FORM.tired ? 0.5 : 1
    const m = mentalOf(world, id) // 내 선수는 멘탈에 따라 감이 움직이는 폭이 다르다
    st.form = stepped(st.form ?? 0, surprise * gain * tired * m.gain * (surprise > 0 ? m.gainUp : 1))
    markDeep(st)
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
      const kind = world.players[id].position !== 'P' ? 'bat' : starters.has(id) ? 'sp' : 'rp'
      // 부진은 호조보다 천천히 식는다. 부진 진단 대화를 한 뒤 며칠은 더 빨리 식는다(내 선수)
      const mend = st.mend && st.mend.year === world.year && st.mend.until >= world.dayIndex ? st.mend.power : 0
      if (st.mend && !mend) delete st.mend
      let form = (st.form ?? 0) * ((st.form ?? 0) < 0 ? FORM.keepSlump[kind] ** (mentalOf(world, id).slump + mend) : FORM.keep[kind])
      // 난수는 늘 같은 수만큼 뽑는다. 올 시즌 한 경기도 안 뛴 선수에게는 감이 오지도 빠지지도 않는다(0경기인데 부진으로 뜨지 않게)
      if (rng.next() < FORM.luck.p) { const d = rng.next() < 0.5 ? FORM.luck.up : -FORM.luck.down; if (world.stats[id]?.g) form = stepped(form, d) }
      if (Math.abs(form) < 0.1) delete st.form
      else st.form = form
      markDeep(st)
    }
  }
}
