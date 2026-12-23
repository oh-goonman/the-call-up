import { expect, test } from 'vitest'
import { changeStyle } from '../../src/career/career'
import { ruleDecisions } from '../../src/career/decisions'
import { FORM } from '../../src/career/rules'
import { easeSlump, tickForm, updateForm } from '../../src/career/streak'
import { aiMentalStyle, mentalOf, MENTAL_STYLES } from '../../src/career/style'
import { applyAction } from '../../src/career/training'
import { emptyBat, emptyStat, type CareerStyle, type World, myStatus } from '../../src/career/world'
import { newWorld, nextWeek, pitcherInput } from './fixtures'

const styled = (careerStyle?: CareerStyle) => { const w = newWorld(1); w.me.careerStyle = careerStyle; return w }

/** 평소 .300 타자가 4타수 4안타를 친 날의 감 변화 */
function hotDay(w: World, hit: number): number {
  const id = w.me.playerId
  w.stats[id] = { ...emptyStat(), bat: { ...emptyBat(), pa: 100, ab: 100, h: 30 } }
  delete myStatus(w).form
  updateForm(w, { batting: { [id]: { ...emptyBat(), pa: 4, ab: 4, h: hit } }, pitching: {} }, new Set())
  return myStatus(w).form!
}

test('멘탈이 없거나 옛 값이면 보정 없음, 남의 선수는 id에서 정한 멘탈', () => {
  const none = { gain: 1, gainUp: 1, slump: 1, rest: 1, press: 1 }
  expect(mentalOf(styled(), styled().me.playerId)).toEqual(none)
  expect(mentalOf(styled('grinder' as CareerStyle), styled().me.playerId)).toEqual(none)
  expect(mentalOf(styled('streaky'), 'someone-else')).toEqual({ ...none, ...MENTAL_STYLES[aiMentalStyle('someone-else')] }) // 내 멘탈과 무관하다
})

test('감의 폭: 꾸준형 ×0.6, 기복형 ×1.4, 회복형은 오를 때만 ×0.9', () => {
  const base = hotDay(styled(), 4), cold = (s?: CareerStyle) => hotDay(styled(s), 0)
  expect(base).toBeGreaterThan(0)
  expect(hotDay(styled('steady'), 4)).toBeCloseTo(base * 0.6, 6)
  expect(hotDay(styled('streaky'), 4)).toBeCloseTo(base * 1.4, 6)
  expect(hotDay(styled('rebound'), 4)).toBeCloseTo(base * 0.9, 6)
  // 부진할 때: 기복형은 더 깊이, 꾸준형은 얕게, 회복형은 그대로
  expect(cold()).toBeLessThan(0)
  expect(cold('streaky')).toBeCloseTo(cold() * 1.4, 6); expect(cold('steady')).toBeCloseTo(cold() * 0.6, 6); expect(cold('rebound')).toBeCloseTo(cold(), 6)
})

test('회복형: 슬럼프가 하루 지나면 더 많이 식고, 휴식하면 두 번 쉰 만큼 풀린다', () => {
  // 까닭 없는 감(운)이 끼지 않는 날을 찾아 견준다
  const day = (s: CareerStyle | undefined, d: number) => { const w = styled(s); w.dayIndex = d; myStatus(w).form = -4; tickForm(w); return myStatus(w).form ?? 0 }
  let d = 0
  while (Math.abs(day(undefined, d) - -4 * FORM.keep.bat) > 1e-9) d++
  expect(day('rebound', d)).toBeCloseTo(-4 * FORM.keep.bat ** 1.5, 6)
  const rest = (power: number) => { const w = styled(); myStatus(w).form = -4; easeSlump(myStatus(w), power); return myStatus(w).form! }
  expect(rest(1)).toBeCloseTo(-4 * FORM.rest, 6); expect(rest(2)).toBeCloseTo(-4 * FORM.rest ** 2, 6)
  // 훈련에서 쉴 때 회복형의 멘탈이 쓰인다
  const w = styled('rebound'); myStatus(w).form = -4; applyAction(w, { kind: 'rest' })
  expect(myStatus(w).form).toBeCloseTo(-4 * FORM.rest ** 2, 6)
})

test('생성 때 고른 멘탈이 저장된다', () => {
  expect(newWorld(1, { careerStyle: 'rebound' }).me.careerStyle).toBe('rebound')
  expect(newWorld(1).me.careerStyle).toBeUndefined()
})
test('4축 변경: 비시즌에 한 번, 투수도 가능', () => {
  for (const input of [{}, pitcherInput]) {
    const w = newWorld(1, input)
    expect(changeStyle(w, 's4', 'streaky').ok).toBe(false)
    w.phase = 'offseason'
    expect(changeStyle(w, 's4', 'nonsense').ok).toBe(false)
    expect(changeStyle(w, 's4', 'grinder').ok).toBe(false) // 없어진 값
    expect(changeStyle(w, 's4', 'streaky')).toEqual({ ok: true })
    expect(w.me.careerStyle).toBe('streaky')
    expect(changeStyle(w, 's4', 'steady').ok).toBe(false)
  }
})
test('4축만 바꾸면 다음 시즌에 적응 기간이 없다', async () => {
  const w = newWorld(1)
  w.phase = 'offseason'
  changeStyle(w, 's4', 'rebound')
  for (let i = 0; i < 40 && w.phase === 'offseason'; i++) await nextWeek(w, ruleDecisions)
  expect(w.phase).toBe('season')
  expect(myStatus(w).adaptDays).toBe(0)
  expect(w.me.styleChanged.s4).toBeFalsy()
})
