import { createMyPlayer, generatePlayer } from '../../src/career/generate'
import { myRng } from '../../src/career/world'
import { createRng } from '../../src/sim/rng'
import { BATTER_STYLES, choices, type StyleEffect } from '../../src/sim/styles'
import type { BatterStyles } from '../../src/sim/types'
import { hitterInput } from './fixtures'

const bat = (s1: BatterStyles['s1'], s5: BatterStyles['s5']) =>
  createMyPlayer(myRng(1), { ...hitterInput, batStyles: { ...hitterInput.batStyles, s1, s5 } }, 'AA').bat

test('장타형 + 준족형은 파워와 주력이 함께 오른다', () => {
  const plain = bat('gap', 'balanced'), both = bat('power', 'runner')
  const diff = Object.fromEntries(Object.entries(both).map(([k, v]) => [k, v - plain[k as keyof typeof plain]]))
  expect(diff).toEqual({ contact: -9, power: 9, eye: 0, speed: 8, fielding: -4, arm: -4 })
})

test('1축은 컨택·파워·선구, 5축은 주력·수비·어깨 안에서만 주고받는다', () => {
  expect(choices(BATTER_STYLES.s1)).toEqual(['power', 'contact', 'eye', 'gap', 'slugEye', 'allround', 'hardGb', 'pullAir'])
  expect(choices(BATTER_STYLES.s5)).toEqual(['runner', 'defender', 'cannon', 'balanced'])
  for (const [axis, group] of [['s1', ['contact', 'power', 'eye']], ['s5', ['speed', 'fielding', 'arm']]] as const)
    for (const key of choices(BATTER_STYLES[axis] as Record<string, StyleEffect>) as string[]) {
      const r = (BATTER_STYLES[axis] as Record<string, { ratings?: Record<string, number> }>)[key].ratings ?? {}
      expect(Object.keys(r).every(k => (group as readonly string[]).includes(k)), key).toBe(true)
      expect(Object.values(r).reduce((a, b) => a + b, 0), key).toBe(0)
    }
})

test('새로 만드는 선수는 새 스타일만 받고, 5축 능력치 보정도 받는다', () => {
  const rng = createRng(1), by: Record<string, number[]> = {}
  for (let i = 0; i < 600; i++) {
    const p = generatePlayer(rng, { level: 'MLB', position: 'SS', mean: 50 })
    expect(choices(BATTER_STYLES.s1)).toContain(p.batStyles.s1)
    expect(choices(BATTER_STYLES.s5)).toContain(p.batStyles.s5)
    ;(by[p.batStyles.s5!] ??= []).push(p.bat.speed)
  }
  const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length
  expect(mean(by.runner) - mean(by.balanced)).toBeGreaterThan(5)
  expect(mean(by.balanced) - mean(by.cannon)).toBeGreaterThan(1)
})
