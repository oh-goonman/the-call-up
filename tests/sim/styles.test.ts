import { BAT_W } from '../../src/career/overall'
import { BATTER_STYLES, choices, PITCHER_STYLES, type StyleEffect } from '../../src/sim/styles'

const all = [BATTER_STYLES, PITCHER_STYLES].flatMap(g => [g.s1, g.s2, g.s3]).flatMap(o => Object.values(o))
test('스타일 수: 타자 s1 8(옛 스타일 2 포함)·s2 6·s3 4, 투수 s1 7·s2 5·s3 4', () => {
  expect([BATTER_STYLES.s1, BATTER_STYLES.s2, BATTER_STYLES.s3].map(o => Object.keys(o).length)).toEqual([8, 6, 4])
  expect([PITCHER_STYLES.s1, PITCHER_STYLES.s2, PITCHER_STYLES.s3].map(o => Object.keys(o).length)).toEqual([7, 5, 4])
})
test('타자 1축·5축 스타일의 능력치 보정은 종합 가치에 주는 순효과가 0 근처다(투수: command.test)', () => {
  const tables: Record<string, StyleEffect>[] = [BATTER_STYLES.s1, BATTER_STYLES.s5]
  for (const table of tables) for (const k of choices(table)) {
    const net = Object.entries(table[k].ratings ?? {}).reduce((a, [r, v]) => a + BAT_W[r as keyof typeof BAT_W] * (v as number), 0)
    expect([k, Math.abs(net) <= 0.3]).toEqual([k, true])
  }
})
test('배수는 0.7~1.6, ratingDelta 제외', () => {
  for (const e of all) for (const m of [e.pa, e.clutch]) for (const [k, v] of Object.entries(m ?? {}))
    if (k !== 'ratingDelta') { expect(v).toBeGreaterThanOrEqual(0.7); expect(v).toBeLessThanOrEqual(1.6) }
})
test('2·3축 스타일은 효과가 비어 있지 않다(노림수 제외)', () => {
  for (const g of [BATTER_STYLES, PITCHER_STYLES]) for (const e of [...Object.values(g.s2), ...Object.values(g.s3)]) {
    if (e.nameKo === '노림수') continue
    expect(Object.keys({ ...e.pa, ...e.clutch }).length).toBeGreaterThan(0)
  }
})
