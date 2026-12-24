import { FENCE_ANGLES, MLB_PARKS, fenceAt } from '../../src/data/parks-geometry'
import { TEAMS } from '../../src/data/teams'
import { PARK_ENV } from '../../src/data/parks'

test('30개 구단 모두 담장 윤곽이 있고 값이 말이 되는 범위에 있다', () => {
  expect(Object.keys(MLB_PARKS).sort()).toEqual(TEAMS.map(t => t.id).sort())
  for (const [id, g] of Object.entries(MLB_PARKS)) {
    expect(g.dist).toHaveLength(FENCE_ANGLES.length); expect(g.height).toHaveLength(FENCE_ANGLES.length)
    for (const d of g.dist) { expect(d, id).toBeGreaterThanOrEqual(300); expect(d, id).toBeLessThanOrEqual(425) }
    for (const h of g.height) { expect(h, id).toBeGreaterThanOrEqual(3); expect(h, id).toBeLessThanOrEqual(40) }
    expect(Math.max(...g.dist), id).toBeLessThanOrEqual(g.deepest + 8)           // 7점 중 가장 깊은 값은 가장 깊은 지점을 크게 넘지 않는다
    expect(Math.max(...g.height), id).toBeLessThanOrEqual(g.highest)
    expect(g.dist[3], id).toBeGreaterThanOrEqual(Math.min(g.dist[0], g.dist[6]))   // 중앙은 두 선상보다 짧지 않다
    expect(g.azimuthDeg).toBeGreaterThanOrEqual(0); expect(g.azimuthDeg).toBeLessThan(360)
  }
})
test('고도는 쿠어스만 높고, 나머지는 해발 400미터 아래', () => {
  for (const [id, g] of Object.entries(MLB_PARKS)) { if (id === 'COL') expect(g.altitudeM).toBeGreaterThan(1500); else expect(g.altitudeM, id).toBeLessThan(400) }
})
test('보간: 지점에서는 그 값, 사이에서는 직선, 바깥은 양끝 값', () => {
  const f = MLB_PARKS.BOS
  expect(fenceAt(f, 0)).toEqual({ dist: f.dist[0], height: f.height[0] }); expect(fenceAt(f, 90).dist).toBe(f.dist[6])
  expect(fenceAt(f, 7.5).dist).toBeCloseTo((f.dist[0] + f.dist[1]) / 2); expect(fenceAt(f, -5).dist).toBe(f.dist[0]); expect(fenceAt(f, 120).dist).toBe(f.dist[6])
})
test('펜웨이는 좌측 선상이 짧고 담장이 가장 높으며(37피트), 쿠어스는 중앙이 깊다', () => {
  expect(MLB_PARKS.BOS.dist[0]).toBeLessThan(315); expect(MLB_PARKS.BOS.highest).toBe(37)
  expect(MLB_PARKS.COL.dist[3]).toBeGreaterThanOrEqual(414)
})
test('기존 구장 배수 자료와 같은 30개 구장을 다룬다', () => {
  expect(Object.keys(PARK_ENV).sort()).toEqual(Object.keys(MLB_PARKS).sort())
})
