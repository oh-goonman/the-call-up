import { BAT_W, PITCH_W } from '../../src/career/overall'
import { BATTER_STYLES, choices, PITCHER_STYLES, type StyleEffect } from '../../src/sim/styles'

/** 스타일의 능력치 보정이 종합 가치에 주는 순효과(비중 × 보정의 합) */
const net = (e: StyleEffect, w: Record<string, number>) => Object.entries(e.ratings ?? {}).reduce((a, [r, v]) => a + w[r] * (v as number), 0)

test('타자 1축·5축 스타일의 능력치 보정은 종합 가치 순효과가 ±0.3 안이다', () => {
  for (const table of [BATTER_STYLES.s1, BATTER_STYLES.s5] as Record<string, StyleEffect>[])
    for (const k of choices(table)) expect([k, Math.abs(net(table[k], BAT_W)) <= 0.3]).toEqual([k, true])
})

test('1축 투수 스타일은 순효과가 ±0.3 안이고 체력 약점이 없다', () => {
  for (const [k, e] of Object.entries(PITCHER_STYLES.s1))
    expect([k, Math.abs(net(e, PITCH_W)) <= 0.3, (e.ratings?.stamina ?? 0) >= 0]).toEqual([k, true, true])
})
