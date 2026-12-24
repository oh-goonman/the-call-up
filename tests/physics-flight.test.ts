import { describe, expect, it } from 'vitest'
import { airDensityRatio, clearsWall, flightOf, integrate } from '../src/sim/physics/flight'

const rho1 = 1
describe('타구 비행 모델', () => {
  it('통계 기준점: 28° 타구의 비거리', () => {
    const r90 = integrate(90, 28, rho1).range, r100 = integrate(100, 28, rho1).range, r110 = integrate(110, 28, rho1).range
    expect(r90).toBeGreaterThan(320); expect(r90).toBeLessThan(355)
    expect(r100).toBeGreaterThan(385); expect(r100).toBeLessThan(420)
    expect(r110).toBeGreaterThan(445); expect(r110).toBeLessThan(480)
  })
  it('체공 시간과 최적 발사각', () => {
    const h = integrate(100, 28, rho1).hang
    expect(h).toBeGreaterThan(5.0); expect(h).toBeLessThan(6.0)
    let best = -99, bestR = 0
    for (let la = 10; la <= 50; la += 2) { const r = integrate(100, la, rho1).range; if (r > bestR) { bestR = r; best = la } }
    expect(best).toBeGreaterThanOrEqual(24); expect(best).toBeLessThanOrEqual(38)
  })
  it('단조성: 속도↑ 비거리↑, 순풍↑ 비거리↑, 밀도↓ 비거리↑', () => {
    for (let ev = 70; ev < 115; ev += 5) expect(integrate(ev + 5, 28, rho1).range).toBeGreaterThan(integrate(ev, 28, rho1).range)
    expect(integrate(100, 28, rho1, 10).range).toBeGreaterThan(integrate(100, 28, rho1, 0).range)
    expect(integrate(100, 28, rho1, -10).range).toBeLessThan(integrate(100, 28, rho1, 0).range)
    expect(integrate(100, 28, 0.9).range).toBeGreaterThan(integrate(100, 28, 1).range)
  })
  it('환경 민감도: 고지대·기온·바람', () => {
    const base = integrate(105, 28, rho1).range
    const coors = integrate(105, 28, airDensityRatio(22, 1600)).range - base
    expect(coors).toBeGreaterThan(22); expect(coors).toBeLessThan(48)
    const hot = integrate(105, 28, airDensityRatio(32, 0)).range - base
    expect(hot).toBeGreaterThan(2); expect(hot).toBeLessThan(10)
    const cold = base - integrate(105, 28, airDensityRatio(5, 0)).range
    expect(cold).toBeGreaterThan(5); expect(cold).toBeLessThan(20)
    const out = integrate(105, 28, rho1, 10).range - base, inn = base - integrate(105, 28, rho1, -10).range
    expect(out).toBeGreaterThan(15); expect(out).toBeLessThan(50)
    expect(inn).toBeGreaterThan(out - 5)
  })
  it('표 보간 값은 직접 적분과 가깝다', () => {
    for (const [ev, la, rho, w] of [[98, 27, 1, 0], [103, 31, 0.87, 6], [88, 22, 1.0, -7], [110, 25, 0.83, 0], [95, 40, 1.05, 12]] as const) {
      const f = flightOf(ev, la, rho, w), d = integrate(ev, la, rho, w)
      expect(Math.abs(f.range - d.range)).toBeLessThan(8)
      expect(Math.abs(f.hang - d.hang)).toBeLessThan(0.25)
    }
  })
  it('담장 판정', () => {
    const f = flightOf(105, 28)
    expect(clearsWall(f, 330, 8)).toBe(true)
    expect(clearsWall(f, 500, 8)).toBe(false)
    expect(clearsWall(flightOf(90, 12), 330, 8)).toBe(false)
    expect(f.height(0)).toBe(3)
    expect(f.height(f.range + 1)).toBe(0)
  })
  it('땅볼·범위 밖 입력도 안전하다', () => {
    const g = flightOf(60, -20), z = flightOf(150, 90, 0.5, 40)
    for (const v of [g.range, g.hang, z.range, z.hang]) expect(Number.isFinite(v)).toBe(true)
  })
  it('같은 입력은 같은 결과', () => {
    expect(flightOf(101.3, 26.2, 0.9, 4).range).toBe(flightOf(101.3, 26.2, 0.9, 4).range)
  })
})
