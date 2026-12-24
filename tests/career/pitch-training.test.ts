import { expect, test } from 'vitest'
import { applyAction, validateAction } from '../../src/career/training'
import { TRAIN_PITCH_GAIN, trainTaper } from '../../src/career/rules'
import { newWorld, pitcherInput } from './fixtures'

const setup = () => {
  const w = newWorld(1, pitcherInput), me = w.players[w.me.playerId]
  me.repertoire = { four: 80, slider: 45, curve: 45 }
  return { w, me }
}

test('투구 훈련: 고른 계열의 구종 숙련도만 오르고, 고르지 않으면 주무기 계열', () => {
  const { w, me } = setup()
  applyAction(w, { kind: 'pitching', family: 'breaking' })
  expect(me.repertoire).toEqual({ four: 80, slider: 45 + TRAIN_PITCH_GAIN * trainTaper(45), curve: 45 + TRAIN_PITCH_GAIN * trainTaper(45) })
  applyAction(w, { kind: 'pitching' })
  expect(me.repertoire!.four).toBe(80 + TRAIN_PITCH_GAIN * trainTaper(80))
  me.repertoire = { four: 99.5, slider: 45 }; applyAction(w, { kind: 'pitching' })
  expect(me.repertoire.four).toBeGreaterThan(99.5); expect(me.repertoire.four).toBeLessThanOrEqual(100) // 상한 가까이에서는 거의 오르지 않는다
  me.repertoire = { four: 100, slider: 45 }; applyAction(w, { kind: 'pitching' }); expect(me.repertoire.four).toBe(100)
})

test('훈련 효과 감쇠: 40까지는 그대로, 그 위로는 상한에 가까울수록 줄고 100에서도 0은 아니다', () => {
  expect(trainTaper(10)).toBe(1); expect(trainTaper(40)).toBe(1)
  expect(trainTaper(70)).toBeCloseTo(0.5); expect(trainTaper(95)).toBeCloseTo(0.1, 1); expect(trainTaper(100)).toBe(0.1)
  for (let v = 41; v <= 100; v++) expect(trainTaper(v)).toBeLessThanOrEqual(trainTaper(v - 1))
  // 한 비시즌(주 2번 × 20주)이면 50에서 시작해도 상한에 닿지 않는다
  let v = 50; for (let i = 0; i < 40; i++) v += TRAIN_PITCH_GAIN * trainTaper(v)
  expect(v).toBeGreaterThan(65); expect(v).toBeLessThan(80)
})

test('던지지 않는 계열은 고를 수 없다', () => {
  const { w } = setup()
  expect(validateAction(w, { kind: 'pitching', family: 'offspeed' })).toContain('던지지 않는')
  expect(validateAction(w, { kind: 'pitching', family: 'fastball' })).toBeNull()
})
