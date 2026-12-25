import { MINOR_PARK_TYPE, PARK_OUTLINES, PARK_TYPE_KO, parkGeometryOf, parkTypeOf, type ParkType } from '../../src/data/parks-virtual'
import { MLB_PARKS } from '../../src/data/parks-geometry'
import { PARK_LIST, clubsAt } from '../../src/data/ballparks'
import { LEVELS, TEAMS } from '../../src/data/teams'

test('30개 구단 × 마이너 5레벨이 모두 정해져 있고, SF AAA만 애슬레틱스 구장 데이터를 쓴다', () => {
  expect(Object.keys(MINOR_PARK_TYPE).sort()).toEqual(TEAMS.map(t => t.id).sort())
  for (const t of TEAMS) for (const lv of LEVELS) {
    if (lv === 'MLB') continue
    const type = MINOR_PARK_TYPE[t.id][lv]
    if (t.id === 'SF' && lv === 'AAA') expect(type).toBe('ATH'); else expect(Object.keys(PARK_TYPE_KO)).toContain(type)
  }
  expect(parkGeometryOf('SF', 'AAA')).toBe(MLB_PARKS.ATH)
  expect(parkGeometryOf('NYY', 'MLB')).toBe(MLB_PARKS.NYY)
})
test('같은 구장을 쓰는 곳은 같은 윤곽이다', () => {
  for (const park of PARK_LIST) {
    const clubs = clubsAt(park)
    if (clubs.length < 2) continue
    const geo = clubs.map(c => JSON.stringify(parkGeometryOf(c.teamId, c.level)))
    expect(new Set(geo).size, park).toBe(1)
  }
})
test('유형의 성격: 타자 친화형은 짧고 투수 친화형은 깊고, 단축형은 그쪽 선상만 짧고, 중앙 확장형은 중앙이 깊고, 고담장형은 높다', () => {
  const o = PARK_OUTLINES, sum = (t: ParkType) => o[t].dist.reduce((a, b) => a + b, 0)
  expect(sum('hitter')).toBeLessThan(sum('standard')); expect(sum('pitcher')).toBeGreaterThan(sum('standard'))
  expect(o.leftShort.dist[0]).toBeLessThan(o.standard.dist[0]); expect(o.leftShort.dist[6]).toBe(o.standard.dist[6])
  expect(o.rightShort.dist[6]).toBeLessThan(o.standard.dist[6]); expect(o.rightShort.dist[0]).toBe(o.standard.dist[0])
  expect(o.deepCenter.dist[3]).toBeGreaterThan(o.standard.dist[3] + 15)
  expect(Math.min(...o.highWall.height)).toBeGreaterThan(Math.max(...o.standard.height) + 8); expect(o.highWall.dist).toEqual(o.standard.dist)
  expect(o.asymmetric.dist[0]).toBeLessThan(o.asymmetric.dist[6] - 20)
  for (const t of Object.keys(o) as ParkType[]) { expect(o[t].dist).toHaveLength(7); expect(o[t].height).toHaveLength(7); for (const d of o[t].dist) { expect(d).toBeGreaterThanOrEqual(300); expect(d).toBeLessThanOrEqual(425) } }
})
test('가상 구장 윤곽은 결정적이고, 비대칭형은 구장에 따라 좌우가 뒤집힌다', () => {
  const asym = TEAMS.flatMap(t => (['AAA', 'AA', 'A+', 'A', 'ROK'] as const).filter(lv => parkTypeOf(t.id, lv) === 'asymmetric').map(lv => parkGeometryOf(t.id, lv)))
  expect(asym.length).toBeGreaterThan(6)
  expect(JSON.stringify(parkGeometryOf('BOS', 'AAA'))).toBe(JSON.stringify(parkGeometryOf('BOS', 'AAA')))
  expect(asym.some(g => g.dist[0] < g.dist[6])).toBe(true); expect(asym.some(g => g.dist[0] > g.dist[6])).toBe(true)
})
test('유형 분포(참고): 표준형이 가장 많고 모든 유형이 한 번 이상 쓰인다', () => {
  const count: Record<string, number> = {}
  for (const t of TEAMS) for (const lv of ['AAA', 'AA', 'A+', 'A', 'ROK'] as const) { const ty = parkTypeOf(t.id, lv); if (ty) count[ty] = (count[ty] ?? 0) + 1 }
  expect(Object.keys(count).sort()).toEqual(Object.keys(PARK_OUTLINES).sort())
  expect(Math.max(...Object.values(count))).toBe(count.standard)
})

test('담장 반발: 메이저는 조사한 4곳만 보통이 아니고, 마이너는 높은 담장 유형만 높음', async () => {
  const odd = Object.entries(MLB_PARKS).filter(([, g]) => g.wallBounce !== 'normal').map(([t, g]) => `${t}:${g.wallBounce}`).sort()
  expect(odd).toEqual(['BOS:high', 'CHC:low', 'HOU:high', 'SF:high'])
  for (const t of TEAMS) for (const lv of ['AAA', 'AA', 'A+', 'A', 'ROK'] as const) {
    const type = parkTypeOf(t.id, lv), g = parkGeometryOf(t.id, lv)
    if (type) expect(g.wallBounce).toBe(type === 'highWall' ? 'high' : 'normal')
  }
})

