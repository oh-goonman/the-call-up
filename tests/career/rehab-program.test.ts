import { rehabPlan, rehabStage } from '../../src/career/rehab-program'
import { applyAction } from '../../src/career/training'
import { myStatus, type InjuryPart } from '../../src/career/world'
import { newWorld, pitcherInput } from './fixtures'

/** total일짜리 부상에서 left일이 남은 내 선수 */
function hurt(part: InjuryPart, total: number, left: number, pitcher = false) {
  const w = newWorld(1, pitcher ? pitcherInput : {})
  myStatus(w).injury = { name: '테스트', daysLeft: left, spec: { name: '테스트', severity: 'moderate', minDays: 11, maxDays: 40, part } }
  w.me.health = { ...w.me.health, injury: { total } }
  return w
}

test('재활 단계: 처음 30%는 안정기, 80%까지 회복기, 그 뒤는 복귀 준비기', () => {
  expect(rehabStage(hurt('knee', 20, 18))).toBe('settle')
  expect(rehabStage(hurt('knee', 20, 10))).toBe('recover')
  expect(rehabStage(hurt('knee', 20, 3))).toBe('ready')
  expect(rehabStage(newWorld(1))).toBeNull()
})

test('부위별 프로그램: 회복기는 다치지 않은 곳을, 복귀 준비기는 다친 곳을 훈련한다', () => {
  expect(Object.keys(rehabPlan(hurt('knee', 20, 10))!.exp)).toEqual(['eye'])           // 무릎 다친 타자: 하체는 쉬고 선구안
  expect(Object.keys(rehabPlan(hurt('knee', 20, 3))!.exp)).toContain('speed')          // 복귀 준비: 다시 달린다
  expect(Object.keys(rehabPlan(hurt('elbow', 20, 10, true))!.exp)).toEqual(['stamina'])  // 팔꿈치 다친 투수: 던지지 않고 체력
  expect(Object.keys(rehabPlan(hurt('elbow', 20, 3, true))!.exp)).toContain('velocity') // 롱토스·불펜
  expect(rehabPlan(hurt('head', 20, 10))!.exp).toEqual({})                             // 뇌진탕은 절차만
  expect(rehabPlan(hurt('knee', 20, 10))!.title).toBe('무릎 재활 · 회복기')
})

test('다친 날의 휴식은 재활 훈련이라 프로그램의 경험치가 쌓이고, 안정기에는 쌓이지 않는다', () => {
  const w = hurt('knee', 20, 10), before = myStatus(w).exp.eye ?? 0
  applyAction(w, { kind: 'rest' })
  expect(myStatus(w).exp.eye).toBeCloseTo(before + 1, 6)
  const s = hurt('knee', 20, 19), exp = { ...myStatus(s).exp }
  applyAction(s, { kind: 'rest' })
  expect(myStatus(s).exp).toEqual(exp)
})
