import { FRONT_SIGN } from '../../src/career/front-sign'
import { styleWeights } from '../../src/career/front-move'
import { runFreeAgency } from '../../src/career/gm-ai'
import type { FrontStyle } from '../../src/career/staff'
import { TEAMS } from '../../src/data/teams'
import { newWorld } from './fixtures'

const STYLES = Object.keys(FRONT_SIGN) as FrontStyle[]

test('영입 마진·나이 선호는 구단 수로 가중한 리그 평균이 0이다', () => {
  const w = styleWeights(), total = Object.values(w).reduce((a, b) => a + b, 0)
  for (const k of ['margin', 'age'] as const) expect(STYLES.reduce((s, st) => s + FRONT_SIGN[st][k] * w[st], 0) / total).toBeCloseTo(0, 6)
})

test('윈나우·빅마켓은 서두르고, 리빌딩·육성형은 젊은 선수를 좋아한다', () => {
  expect(FRONT_SIGN.winNow.margin).toBeLessThan(FRONT_SIGN.data.margin)
  expect(FRONT_SIGN.bigMarket.perWeek).toBeGreaterThan(FRONT_SIGN.develop.perWeek)
  expect(FRONT_SIGN.rebuild.age).toBeGreaterThan(FRONT_SIGN.traditional.age)
  expect(FRONT_SIGN.data.thrift).toBeLessThan(FRONT_SIGN.winNow.thrift)
})

test('전 구단 영입 수는 성향이 없던 때와 비슷하다(±15%)', () => {
  const total = (neutral: boolean) => {
    const w = newWorld(1), saved = STYLES.map(s => ({ ...FRONT_SIGN[s] }))
    if (neutral) for (const p of Object.values(FRONT_SIGN)) Object.assign(p, { margin: 0, age: 0, perWeek: 2, thrift: Infinity })
    try { return runFreeAgency(w).signed.length } finally { STYLES.forEach((s, i) => Object.assign(FRONT_SIGN[s], saved[i])) }
  }
  const base = total(true), styled = total(false)
  expect(TEAMS.length).toBeGreaterThan(0)
  expect(Math.abs(styled - base)).toBeLessThanOrEqual(Math.max(2, base * 0.15))
})
