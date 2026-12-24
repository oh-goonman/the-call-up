import { describe, expect, it } from 'vitest'
import { createRng } from '../../src/sim/rng'
import { simulateGame } from '../../src/sim/game'
import { MLB_PARKS } from '../../src/data/parks-geometry'
import { makeSide } from '../sim/fixtures'
import type { ScoutRow } from '../../src/career/scout'
import { ballSummary, envEffect, isBarrel, isHard, otherParks, parkFit, regrets, replay, shapeOf, weatherTable } from '../../src/career/ball-view'

const weather = { tempC: 30, windOut: 0.4, rain: false, indoor: false }
/** 물리 엔진으로 경기를 돌려 한 타자의 타석 기록을 복기 행으로 바꾼다 */
function rowsFrom(games: number, seed = 5): ScoutRow[] {
  const rows: ScoutRow[] = []
  for (let g = 0; g < games; g++) {
    const rng = createRng(seed + g), home = makeSide(rng, 'COL'), away = makeSide(rng, 'BOS')
    for (const batter of [home.lineup[2].player, away.lineup[3].player]) {
      const res = simulateGame({ home, away, weather, postseason: false, physics: true, park: MLB_PARKS.COL, pitchLogFor: batter.id }, createRng(seed + g))
      for (const e of res.paLog ?? []) if (e.batterId === batter.id && e.bl) rows.push({ y: 2027, d: g, lv: 'MLB', opp: 'BOS', park: 'COL', home: 1, who: 'x', hand: 'R', inn: 1, outs: 0, risp: 0, on: 0, o: e.o, bt: e.bt, q: e.q, z: e.z, dr: e.dr, rbi: 0, bl: e.bl, wx: [weather.tempC, Math.round(weather.windOut * 10)], p: [] })
    }
  }
  return rows
}
const rows = rowsFrom(40), air = rows.filter(r => r.bl![3] > 0)

describe('타구 분석 계산', () => {
  it('다시 날려 본 비거리가 기록과 같고, 담장 통과가 홈런 결과와 맞는다', () => {
    expect(air.length).toBeGreaterThan(50)
    for (const r of air) {
      const p = replay(r)!
      expect(Math.abs(p.dist - r.bl![3])).toBeLessThanOrEqual(3)
      expect(p.homer).toBe(r.o === 'HR')
      if (r.o === 'HR') expect(p.margin.kind).toBe('over')
    }
  })
  it('환경 기여의 합은 총 변화와 같고, 쿠어스의 고도는 비거리를 늘린다', () => {
    const e = air.map(envEffect).filter(Boolean).map(x => x!)
    expect(e.length).toBeGreaterThan(50)
    for (const x of e) expect(x.alt + x.temp + x.wind).toBeCloseTo(x.total, 6)
    expect(e.every(x => x.alt > 0)).toBe(true); expect(e.reduce((a, x) => a + x.alt, 0) / e.length).toBeGreaterThan(8)
    expect(e.every(x => x.temp > 0)).toBe(true)   // 30°C는 22°C보다 덥다
    expect(e.every(x => x.wind > -3)).toBe(true); expect(e.reduce((a, x) => a + x.wind, 0)).toBeGreaterThan(0)   // 순풍(높이 뜬 팝업은 거의 영향이 없다)
  })
  it('다른 구장: 30곳, 홈런 구장이 앞에 오고 실제 홈런은 자기 구장 포함', () => {
    for (const r of air) {
      const list = otherParks(r)!
      expect(list).toHaveLength(30)
      const idx = list.findIndex(x => !x.homer)
      if (idx >= 0) expect(list.slice(idx).every(x => !x.homer)).toBe(true)
      if (r.o === 'HR') expect(list.find(x => x.team === 'COL')!.homer).toBe(true)
    }
  })
  it('배럴·강타·타구 모양 기준', () => {
    expect(isHard(94.9)).toBe(false); expect(isHard(95)).toBe(true)
    expect(isBarrel(98, 28)).toBe(true); expect(isBarrel(98, 20)).toBe(false); expect(isBarrel(97.9, 28)).toBe(false)
    expect(isBarrel(104, 18)).toBe(true); expect(isBarrel(104, 5)).toBe(false); expect(isBarrel(110, 45)).toBe(true); expect(isBarrel(110, 52)).toBe(false)
    expect([shapeOf(-5), shapeOf(15), shapeOf(35), shapeOf(60)]).toEqual(['GB', 'LD', 'FB', 'PU'])
  })
  it('요약, 구장 적합도, 날씨별, 아쉬운 타구', () => {
    const s = ballSummary(rows)!
    expect(s.n).toBe(rows.length); expect(s.ev).toBeGreaterThan(70); expect(s.evMax).toBeGreaterThanOrEqual(s.ev)
    expect(s.hard).toBeGreaterThan(0)
    expect(ballSummary([])).toBeNull()
    const fit = parkFit(rows)
    expect(fit).toHaveLength(30); expect(fit[0].hr).toBeGreaterThanOrEqual(fit[29].hr)
    const w = weatherTable(rows)
    expect(w.temp.find(x => x.label.startsWith('29'))!.n).toBe(air.filter(r => r.bl![1] >= 8).length)   // 모든 경기가 30°C
    expect(w.wind.find(x => x.label === '순풍')!.n).toBeGreaterThan(0)
    for (const g of regrets(rows)) { expect(g.row.o).not.toBe('HR'); expect(g.hard || g.parks > 0).toBe(true) }
  })
  it('기록이 없는 예전 타석은 건너뛴다', () => {
    const old = { ...rows[0], bl: undefined, wx: undefined } as ScoutRow
    expect(replay(old)).toBeNull(); expect(envEffect(old)).toBeNull(); expect(otherParks(old)).toBeNull(); expect(ballSummary([old])).toBeNull()
  })
})

describe('타구 추세', () => {
  it('이동 평균과 시즌·묶음 표', async () => {
    const { ballTrend, ballBlocks } = await import('../../src/career/ball-view')
    const t = ballTrend(rows, 5)
    expect(t.labels.length).toBe(t.ev.length); expect(t.ev.every(v => v > 50 && v < 120)).toBe(true)
    const b = ballBlocks(rows, 15)
    expect(b.seasons).toHaveLength(1); expect(b.seasons[0].n).toBe(rows.length)
    expect(b.blocks.reduce((a, x) => a + x.n, 0)).toBe(rows.length); expect(b.blocks[0].games).toBe(Math.min(15, b.seasons[0].games))
  })
})
