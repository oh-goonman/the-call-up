import { generatePlayer } from '../../src/career/generate'
import { overall } from '../../src/career/overall'
import { PITCHER_STYLES } from '../../src/sim/styles'
import { createRng } from '../../src/sim/rng'

const pitchers = (n: number, mean?: number) => { const rng = createRng(7); return Array.from({ length: n }, () => generatePlayer(rng, { level: 'MLB', position: 'P', mean })) }
const corr = (xs: number[], ys: number[]) => { const m = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length, mx = m(xs), my = m(ys); let c = 0, vx = 0, vy = 0; xs.forEach((x, i) => { c += (x - mx) * (ys[i] - my); vx += (x - mx) ** 2; vy += (ys[i] - my) ** 2 }); return c / Math.sqrt(vx * vy) }

test('커맨드는 제구와 평균이 비슷하고(스타일 보정 차이만큼) 상관이 약 0.5이다', () => {
  const ps = pitchers(4000), c = ps.map(p => p.pitch!.control), k = ps.map(p => p.pitch!.command)
  const mean = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length
  expect(Math.abs(mean(c) - mean(k))).toBeLessThan(1.5) // 스타일 보정의 평균은 빼고 뽑으므로 평균이 같다
  const r = corr(c, k); expect(r).toBeGreaterThan(0.4); expect(r).toBeLessThan(0.68)
})

test('종합 가치의 평균이 제구 하나이던 때와 같고, 모든 능력이 같으면 그 값이다', () => {
  const p = pitchers(1)[0]
  expect(overall({ ...p, pitch: { velocity: 60, stuff: 60, movement: 60, control: 60, command: 60, stamina: 60 } })).toBeCloseTo(60, 6)
})

test('1축 투수 스타일은 체력 약점이 없고, 능력치 보정이 종합 가치에 주는 순효과가 0 근처이다', () => {
  const W = { stuff: 0.25, velocity: 0.2, movement: 0.2, control: 0.12, command: 0.13, stamina: 0.1 } as const
  for (const [k, e] of Object.entries(PITCHER_STYLES.s1)) {
    const r = e.ratings ?? {}, net = Object.entries(r).reduce((a, [x, v]) => a + W[x as keyof typeof W] * (v as number), 0)
    expect([k, Math.abs(net) <= 0.3, (r.stamina ?? 0) >= 0]).toEqual([k, true, true])
  }
})
