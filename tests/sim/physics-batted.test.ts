import { describe, expect, it } from 'vitest'
import { createRng } from '../../src/sim/rng'
import { generatePlayer } from '../../src/career/generate'
import { resolvePa, type PaContext, type PaResult } from '../../src/sim/pa'
import { drawBall, ZONE_ANGLE } from '../../src/sim/physics/batted'
import { ZONES } from '../../src/sim/zones'
import type { Player } from '../../src/sim/types'

const batter = (power: number): Player => ({ ...generatePlayer(createRng(9), { level: 'MLB', position: '1B', mean: 50 }),
  bat: { contact: 50, power, eye: 50, speed: 50, fielding: 50, arm: 50 }, batStyles: { s1: 'gap', s2: 'firstPitch', s3: 'calm' } })
const pitcher = (): Player => ({ ...generatePlayer(createRng(8), { level: 'MLB', position: 'P', mean: 50 }),
  pitch: { velocity: 50, stuff: 50, movement: 50, control: 50, command: 50, stamina: 50 }, pitchStyles: { s1: 'command', s2: 'cat', s3: 'calculated' } })
const ctx = (b: Player, physics: boolean): PaContext => ({ batter: b, pitcher: pitcher(), defenseFielding: 50,
  weather: { tempC: 22, windOut: 0, rain: false, indoor: true }, clutch: false, timesFaced: 1, guessTarget: null, postseason: false, physics })
const run = (c: PaContext, n: number, seed = 3): PaResult[] => { const r = createRng(seed); return Array.from({ length: n }, () => resolvePa(c, r)) }
const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length

describe('타구 생성(M2)', () => {
  it('물리 옵션을 켜도 타석 결과는 그대로이고 타구값만 붙는다', () => {
    const off = run(ctx(batter(50), false), 3000), on = run(ctx(batter(50), true), 3000)
    expect(on.map(({ ball: _b, ...r }) => r)).toEqual(off)
    for (const r of on) expect(!!r.ball).toBe(r.bbType !== null)
    expect(off.some(r => r.ball)).toBe(false)
  })
  it('같은 시드 같은 타구', () => {
    expect(run(ctx(batter(50), true), 300, 7)).toEqual(run(ctx(batter(50), true), 300, 7))
  })
  it('범주 안의 값이다: 종류별 발사각, 질별 타구 속도', () => {
    const rs = run(ctx(batter(50), true), 20000).filter(r => r.ball)
    const la = (t: string) => rs.filter(r => r.bbType === t).map(r => r.ball!.la), ev = (q: string) => rs.filter(r => r.quality === q).map(r => r.ball!.ev)
    expect(mean(la('GB'))).toBeLessThan(0); expect(Math.max(...la('GB'))).toBeLessThanOrEqual(8.05)
    expect(mean(la('LD'))).toBeGreaterThan(10); expect(mean(la('LD'))).toBeLessThan(22)
    expect(mean(la('FB'))).toBeGreaterThan(26); expect(mean(la('FB'))).toBeLessThan(40)
    expect(Math.min(...la('PU'))).toBeGreaterThanOrEqual(49.9)
    expect(mean(ev('weak'))).toBeLessThan(mean(ev('medium'))); expect(mean(ev('medium'))).toBeLessThan(mean(ev('hard'))); expect(mean(ev('hard'))).toBeLessThan(mean(ev('barrel')))
    for (const r of rs) { expect(r.ball!.sa).toBeGreaterThanOrEqual(0); expect(r.ball!.sa).toBeLessThanOrEqual(90) }
  })
  it('전체 평균 타구 속도·발사각은 현실 범위', () => {
    const rs = run(ctx(batter(50), true), 20000).filter(r => r.ball)
    const ev = mean(rs.map(r => r.ball!.ev)), la = mean(rs.map(r => r.ball!.la))
    expect(ev).toBeGreaterThan(82); expect(ev).toBeLessThan(92)
    expect(la).toBeGreaterThan(5); expect(la).toBeLessThan(20)
  })
  it('파워가 높으면 평균 타구 속도가 높다', () => {
    const avgEv = (p: number) => mean(run(ctx(batter(p), true), 12000).filter(r => r.ball).map(r => r.ball!.ev))
    expect(avgEv(80)).toBeGreaterThan(avgEv(30) + 1)
  })
  it('홈런 타구는 강한 뜬공 쪽이다', () => {
    const hr = run(ctx(batter(70), true), 40000).filter(r => r.outcome === 'HR')
    expect(hr.length).toBeGreaterThan(50)
    for (const r of hr) { expect(r.ball!.ev).toBeGreaterThanOrEqual(95); expect(r.ball!.la).toBeGreaterThanOrEqual(22); expect(r.ball!.la).toBeLessThanOrEqual(38) }
  })
  it('좌우각은 구역 방향을 따른다', () => {
    const rng = createRng(1)
    for (const z of ZONES) {
      const sa = mean(Array.from({ length: 400 }, () => drawBall(rng, 'FB', 'hard', z, 50).sa))
      expect(Math.abs(sa - ZONE_ANGLE[z])).toBeLessThan(4)
    }
    expect(ZONE_ANGLE.LFL).toBeLessThan(ZONE_ANGLE.CF); expect(ZONE_ANGLE.CF).toBeLessThan(ZONE_ANGLE.RFL)
  })
})
