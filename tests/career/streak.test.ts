import { stepDay } from '../../src/career/career'
import { ruleDecisions } from '../../src/career/decisions'
import { FORM } from '../../src/career/rules'
import { streakOf, tickForm, updateForm } from '../../src/career/streak'
import { applyAction } from '../../src/career/training'
import { emptyStat } from '../../src/career/world'
import { withForm, type BattingLine, type PitchingLine } from '../../src/sim/game'
import { formLevel } from '../../src/ui/format'
import { newWorld, pitcherInput } from './fixtures'

type W = ReturnType<typeof newWorld>
const bat = (pa: number, h: number, hr = 0): BattingLine => ({ ...emptyStat().bat, pa, ab: pa, h, hr })
const pit = (bf: number, h: number, hr = 0): PitchingLine => ({ ...emptyStat().pitch, bf, outs: bf - h, h, hr })
/** 내 선수가 시즌 200타석(상대 타자)에서 안타 hits개를 친(맞은) 뒤의 월드 */
function season(hits: number, patch = {}): W {
  const w = newWorld(1, patch), st = (w.stats[w.me.playerId] = emptyStat())
  if (w.players[w.me.playerId].position === 'P') st.pitch = pit(200, hits)
  else st.bat = bat(200, hits)
  return w
}
/** 경기 하나를 치른 뒤의 흐름 값 */
function after(w: W, line: BattingLine | PitchingLine, form = 0): number {
  const id = w.me.playerId, st = w.status[id], isP = w.players[id].position === 'P'
  if (form) st.form = form
  updateForm(w, { batting: isP ? {} : { [id]: line as BattingLine }, pitching: isP ? { [id]: line as PitchingLine } : {} }, new Set())
  return st.form ?? 0
}

test('잘 치면 오르고 못 치면 내린다. 기준은 리그가 아니라 자기 평소 성적이다', () => {
  expect(after(season(50), bat(4, 2))).toBeGreaterThan(0)
  expect(after(season(50), bat(4, 0))).toBeLessThan(0)
  // 같은 4타수 1안타라도 평소 .150 타자에게는 호조, .400 타자에게는 부진
  expect(after(season(30), bat(4, 1))).toBeGreaterThan(0)
  expect(after(season(80), bat(4, 1))).toBeLessThan(0)
})
test('잘 친 경기 하나(홈런 포함 2안타)만으로는 보통에서 벗어나지 않는다', () => {
  expect(streakOf({ form: after(season(50), bat(4, 2, 1)) })).toBe(0)
  expect(streakOf({ form: after(season(50), bat(4, 2, 1), after(season(50), bat(4, 2, 1))) })).toBeGreaterThan(0) // 이어지면 오른다
})
test('투수는 덜 맞으면 오르고 많이 맞으면 내린다', () => {
  expect(after(season(50, pitcherInput), pit(20, 1))).toBeGreaterThan(0)
  expect(after(season(50, pitcherInput), pit(20, 10, 2))).toBeLessThan(0)
})
test('평소 실력을 알 만큼 뛰기 전에는 움직이지 않는다', () => {
  const w = season(50)
  w.stats[w.me.playerId].bat = bat(FORM.minSample - 1, 10)
  expect(after(w, bat(4, 4, 2))).toBe(0)
})
test('피곤하면 감이 덜 올라오지만, 내려가는 폭은 그대로다', () => {
  const at = (fatigue: number, line: BattingLine) => { const w = season(50); w.status[w.me.playerId].fatigue = fatigue; return after(w, line) }
  expect(at(FORM.tired, bat(4, 3))).toBeCloseTo(at(0, bat(4, 3)) / 2)
  expect(at(FORM.tired, bat(4, 0))).toBeCloseTo(at(0, bat(4, 0)))
})
test('흐름은 ±5를 넘지 않고, 화면에 반영하는 값은 소수점을 버린다', () => {
  expect(after(season(50), bat(6, 6, 6), 4.9)).toBe(5)
  expect(after(season(50), bat(6, 0), -4.9)).toBe(-5)
  expect([4.9, 2.5, 1.9, 0, -1.9, -4.9].map(form => streakOf({ form }) + 0)).toEqual([4, 2, 0, 0, 0, -4])
})
test('경기가 없으면 0으로 식고, 거의 0이면 값을 지운다', () => {
  const w = newWorld(1), st = w.status[w.me.playerId]
  st.form = 5
  for (let d = 0; d < 200; d++) { w.dayIndex = d; tickForm(w); if (d === 10) expect(st.form ?? 0).toBeLessThan(5) }
  expect(Math.abs(st.form ?? 0)).toBeLessThan(5)
  const quiet = Object.values(w.status).filter(s => streakOf(s) === 0).length
  expect(quiet / Object.keys(w.status).length).toBeGreaterThan(0.8) // 운만으로는 대부분 평범하다
})
test('타자는 컨택·파워·선구만, 투수는 구속·구위·무브먼트·제구만 오르내린다', () => {
  const w = newWorld(1, pitcherInput), pitcher = w.players[w.me.playerId]
  const hitter = Object.values(w.players).find(p => p.position !== 'P')!
  const h = withForm(hitter, undefined, { [hitter.id]: 4 }), p = withForm(pitcher, undefined, { [pitcher.id]: -4 })
  for (const k of ['contact', 'power', 'eye'] as const) expect(h.bat[k]).toBe(Math.min(99, hitter.bat[k] + 4))
  for (const k of ['speed', 'fielding', 'arm'] as const) expect(h.bat[k]).toBe(hitter.bat[k])
  for (const k of ['velocity', 'stuff', 'movement', 'control'] as const) expect(p.pitch![k]).toBe(Math.max(1, pitcher.pitch![k] - 4))
  expect(p.pitch!.stamina).toBe(pitcher.pitch!.stamina); expect(p.bat).toEqual(pitcher.bat)
  // 컨디션은 전부에, 흐름은 그 위에
  expect(withForm(hitter, { [hitter.id]: 1 }, { [hitter.id]: 4 }).bat.speed).toBe(Math.min(99, hitter.bat.speed + 1))
})
test('휴식 훈련은 고른 순간 감을 바꾸지 않고, 그날을 표시만 한다(경기에 빠졌는지는 하루 끝에 본다)', () => {
  const w = newWorld(1), st = w.status[w.me.playerId]
  st.form = -4; applyAction(w, { kind: 'rest' }); expect(st.form).toBe(-4); expect(st.restDay).toBe(w.dayIndex)
})
test('부진은 호조보다 천천히 식는다', () => {
  expect(FORM.keepSlump.bat).toBeGreaterThan(FORM.keep.bat); expect(FORM.keepSlump.sp).toBeGreaterThan(FORM.keep.sp); expect(FORM.keepSlump.rp).toBeGreaterThan(FORM.keep.rp)
})
test('하루를 진행하면 경기 결과로 흐름이 생긴다', async () => {
  const w = newWorld(2)
  for (let i = 0; i < 25; i++) await stepDay(w, { kind: 'rest' }, ruleDecisions, { fast: true })
  expect(Object.values(w.status).filter(s => streakOf(s) !== 0).length).toBeGreaterThan(100)
}, 60000)
test('화면에는 다섯 단계로만 보여 준다', () => {
  const w = newWorld(3), st = w.status[w.me.playerId]
  const label = (d: number) => { st.form = d; return formLevel(w).label }
  expect([5, 2, 0, -2, -5].map(label)).toEqual(['최상', '좋음', '보통', '부진', '깊은 부진'])
  expect(formLevel(newWorld(3, pitcherInput))).toEqual({ label: '보통', tone: 'normal' })
})
