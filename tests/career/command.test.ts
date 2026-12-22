import { generatePlayer } from '../../src/career/generate'
import { overall } from '../../src/career/overall'
import { PITCHER_STYLES } from '../../src/sim/styles'
import { createRng } from '../../src/sim/rng'

const pitchers = (n: number, mean?: number) => { const rng = createRng(7); return Array.from({ length: n }, () => generatePlayer(rng, { level: 'MLB', position: 'P', mean })) }
const corr = (xs: number[], ys: number[]) => { const m = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length, mx = m(xs), my = m(ys); let c = 0, vx = 0, vy = 0; xs.forEach((x, i) => { c += (x - mx) * (ys[i] - my); vx += (x - mx) ** 2; vy += (ys[i] - my) ** 2 }); return c / Math.sqrt(vx * vy) }

test('커맨드는 제구와 평균이 비슷하고(스타일 보정 차이만큼) 상관이 약 0.5이다', () => {
  const ps = pitchers(4000), c = ps.map(p => p.pitch!.control), k = ps.map(p => p.pitch!.command)
  const mean = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length
  expect(Math.abs(mean(c) - mean(k))).toBeLessThan(3) // 제구파 등 스타일 보정이 커맨드 쪽에 더 얹혀서 생기는 차이
  const r = corr(c, k); expect(r).toBeGreaterThan(0.42); expect(r).toBeLessThan(0.58)
})

test('종합 가치의 평균이 제구 하나이던 때와 같고, 모든 능력이 같으면 그 값이다', () => {
  const p = pitchers(1)[0]
  expect(overall({ ...p, pitch: { velocity: 60, stuff: 60, movement: 60, control: 60, command: 60, stamina: 60 } })).toBeCloseTo(60, 6)
})

test('1축 투수 스타일의 능력치 보정은 모두 합이 0이다', () => {
  for (const [k, e] of Object.entries(PITCHER_STYLES.s1)) expect([k, Object.values(e.ratings ?? {}).reduce((a, b) => a + b, 0)]).toEqual([k, 0])
})
