import { BATTER_STYLES, PITCHER_STYLES } from '../../src/sim/styles'

const all = [BATTER_STYLES, PITCHER_STYLES].flatMap(g => [g.s1, g.s2, g.s3]).flatMap(o => Object.values(o))
test('스타일 수: 타자 s1 10(옛 스타일 2 포함)·s2 6·s3 4, 투수 s1 7·s2 5·s3 4', () => {
  expect([BATTER_STYLES.s1, BATTER_STYLES.s2, BATTER_STYLES.s3].map(o => Object.keys(o).length)).toEqual([10, 6, 4])
  expect([PITCHER_STYLES.s1, PITCHER_STYLES.s2, PITCHER_STYLES.s3].map(o => Object.keys(o).length)).toEqual([7, 5, 4])
})
test('1축 타자 능력치 배분 합은 0(투수는 종합 가치 순효과로 균형을 본다: command.test)', () => {
  for (const e of Object.values(BATTER_STYLES.s1))
    expect(Object.values(e.ratings ?? {}).reduce((a, b) => a + (b ?? 0), 0)).toBe(0)
})
// 2026-12 스타일 개편에서 유형이 뚜렷이 갈리도록 1축·2축 배수 폭을 넓혔다(컨택형 삼진 ×0.75, 선구안형 볼넷 ×1.6 등)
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
