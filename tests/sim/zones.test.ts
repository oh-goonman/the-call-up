import { expect, test } from 'vitest'
import { createRng } from '../../src/sim/rng'
import { homerZone, isGap, KIND_OF, mirror, pickDir, pickZone, ZONE_FIELDERS, ZONES, zoneMods, type Zone } from '../../src/sim/zones'
import { resolveContact, styleMods, type PaContext } from '../../src/sim/pa'
import { BASE_DIST } from '../../src/sim/styles'
import { indoor, styledBatter, styledPitcher } from './fixtures'

test('구역 보정은 평균이 1: 리그 평균 안타·장타 확률을 바꾸지 않는다', () => {
  const rng = createRng(5)
  for (const t of ['GB', 'LD', 'FB'] as const) {
    let n = 0, hit = 0, hitX = 0, hitTri = 0
    for (let i = 0; i < 60000; i++) {
      const z = pickZone(t, pickDir(0.4, 0, rng), false, 50, rng), m = zoneMods(t, z)
      n++; hit += m.hit; hitX += m.hit * m.xbh; hitTri += m.hit * m.xbh * m.tri
    }
    expect(hit / n).toBeGreaterThan(1.012 * 0.97); expect(hit / n).toBeLessThan(1.012 * 1.03) // 안타 평균(리그 보정 ×1.012 포함)
    expect(hitX / hit).toBeGreaterThan(0.97); expect(hitX / hit).toBeLessThan(1.03)
    expect(hitTri / hitX).toBeGreaterThan(0.97) // 3루타 배수도 평균 1(뜬공·라인드라이브는 리그 보정 ×1.08 포함)
  }
  expect(zoneMods('PU', '3B')).toEqual({ hit: 1, xbh: 1, tri: 1 })
})

test('갭은 안타가 많고 야수 정면은 아웃이 많으며 선상은 장타가 많다', () => {
  for (const t of ['GB', 'LD'] as const) { expect(zoneMods(t, 'G36').hit).toBeGreaterThan(zoneMods(t, 'SS').hit * 1.8); expect(zoneMods(t, 'GM').hit).toBeGreaterThan(zoneMods(t, '2B').hit) }
  expect(zoneMods('FB', 'LC').hit).toBeGreaterThan(zoneMods('FB', 'LF').hit * 1.5)
  expect(zoneMods('LD', 'LFL').xbh).toBeGreaterThan(zoneMods('LD', 'LF').xbh * 1.5)
  expect(zoneMods('FB', 'RC').tri).toBeGreaterThan(zoneMods('FB', 'RF').tri)
  expect(ZONES.filter(isGap)).toEqual(['G36', 'GM', 'G12', 'LC', 'RC'])
  for (const z of ZONES) { expect(ZONE_FIELDERS[z].length).toBe(isGap(z) ? 2 : 1); expect(mirror(mirror(z))).toBe(z); expect(KIND_OF[z]).toBeTruthy() }
})

test('방향: 몸쪽이면 당기고 바깥쪽이면 밀며, 좌타자는 거울이다', () => {
  const rng = createRng(8), share = (lat: number) => { let pull = 0, oppo = 0; for (let i = 0; i < 20000; i++) { const d = pickDir(0.4, lat, rng); if (d === 'pull') pull++; if (d === 'oppo') oppo++ } return { pull: pull / 20000, oppo: oppo / 20000 } }
  const inside = share(1), outside = share(-1)
  expect(inside.pull).toBeGreaterThan(outside.pull + 0.15); expect(outside.oppo).toBeGreaterThan(inside.oppo + 0.1)
  const side = (left: boolean) => { const z: Record<string, number> = {}; for (let i = 0; i < 5000; i++) { const k = pickZone('GB', 'pull', left, 50, rng); z[k] = (z[k] ?? 0) + 1 } return z }
  const r = side(false), l = side(true)
  expect((r.SS ?? 0) + (r['3B'] ?? 0)).toBeGreaterThan(3000); expect((l['2B'] ?? 0) + (l['1B'] ?? 0)).toBeGreaterThan(3000) // 우타자의 당긴 땅볼은 3루·유격수 쪽, 좌타자는 1루·2루 쪽
  expect(['LFL', 'LF', 'LC', 'CF', 'RF'] as Zone[]).toContain(homerZone('pull', false, rng))
})

test('인플레이 결과에 방향과 구역이 붙고, 컨택이 높으면 갭으로 더 보낸다', () => {
  const mk = (contact: number): PaContext => {
    const batter = { ...styledBatter('gap'), dist: { ...BASE_DIST } }; batter.bat = { ...batter.bat, contact }
    return { batter, pitcher: { ...styledPitcher('flyball'), dist: { ...BASE_DIST } }, defenseFielding: 50, weather: indoor, clutch: false, timesFaced: 1, guessTarget: null, postseason: false }
  }
  const gaps = (ctx: PaContext) => { const rng = createRng(3), ms = styleMods(ctx); let g = 0, n = 0; for (let i = 0; i < 40000; i++) { const r = resolveContact(ctx, ms, rng, 4); if (!r.zone || !r.dir) throw new Error('구역이 없습니다'); n++; if (isGap(r.zone)) g++ } return g / n }
  expect(gaps(mk(80))).toBeGreaterThan(gaps(mk(30)))
})
