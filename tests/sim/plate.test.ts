import { createRng } from '../../src/sim/rng'
import { resolvePaPhysics } from '../../src/sim/physics/plate'
import { play } from '../../src/sim/physics/play'
import { collide, hit, prepareHitter, swingChance } from '../../src/sim/physics/swing'
import { zoneOf } from '../../src/sim/physics/strike-zone'
import { NO_LEGS } from '../../src/sim/body'
import { DEFAULT_PARK } from '../../src/sim/physics/park'
import type { PitchRec } from '../../src/sim/pitch'
import { indoor, makeSide } from '../support/sim'

const side = makeSide(createRng(1), 't')
const ctx = { batter: side.lineup[0].player, pitcher: side.startingPitcher, defenseFielding: 50, weather: indoor, clutch: false, timesFaced: 1, guessTarget: null, postseason: false }

test('같은 난수면 같은 타석이고, 투구 기록의 볼카운트가 결과와 맞는다', () => {
  const pa = (seed: number) => { const log: PitchRec[] = []; return { res: resolvePaPhysics(ctx, createRng(seed), log), log } }
  for (let seed = 0; seed < 300; seed++) {
    const { res, log } = pa(seed)
    expect(pa(seed).log).toEqual(log)
    if ('stopped' in res) throw new Error('훅이 없으면 타석은 끝까지 간다')
    expect(log.length).toBe(res.pitches)
    if (res.outcome === 'BB') expect(res.balls).toBe(4)
    if (res.outcome === 'K') expect(res.strikes).toBe(3)
  }
})

test('파울 라인 밖과 곧장 뒤로 뜬 공은 파울이고, 아주 센 뜬공은 홈런이다', () => {
  const at = (ev: number, la: number, sa: number) => play(ev, la, sa, indoor, DEFAULT_PARK, {}, 50, NO_LEGS, createRng(1))
  expect(at(95, 20, -3)).toBeNull()
  expect(at(95, 20, 95)).toBeNull()
  expect(at(70, 80, 45)).toBeNull()
  expect(at(112, 28, 45)!.outcome).toBe('HR')
})

test('정면으로 맞으면 반발×투구 + (1+반발)×배트 속도이고, 비껴 맞으면 느려지며 위를 치면 뜬다', () => {
  const square = collide(85, 10, 72, 10, 0, 0, 0.2)!
  expect(square.ev).toBeCloseTo(0.2 * 85 + 1.2 * 72, 6)
  expect(square.la).toBeCloseTo(10, 6)
  const under = collide(85, 10, 72, 10, 0, 0.7, 0.2)!, over = collide(85, 10, 72, 10, 0, -0.7, 0.2)!
  expect(under.ev).toBeLessThan(square.ev)
  expect(under.la).toBeGreaterThan(35)
  expect(over.la).toBeLessThan(-10)
  expect(under.pull).toBeLessThan(over.pull)
  expect(collide(85, 0, 72, 0, 10, 0, 0.2)!.pull).toBeCloseTo(15.8, 0)   // 배트가 10° 돌면 타구는 더 크게 돈다
})

test('낮은 공은 높은 공보다 낮게 날고, 선구가 좋으면 존 밖 공에 덜 휘두른다', () => {
  const zone = zoneOf(185), th = { mph: 93, t: 0.41, v: [0, -41, -2] as [number, number, number], a: [0, 10, -5] as [number, number, number], x: 0, z: 75 }
  const hitter = prepareHitter(ctx.batter, false)
  const la = (z: number) => { const rng = createRng(7); const xs = Array.from({ length: 4000 }, () => hit(hitter, { x: 0, z, late: 0 }, { ...th, z }, zone, false, rng)).flatMap(c => (c ? [c.la] : [])); return xs.reduce((a, b) => a + b, 0) / xs.length }
  expect(la(zone.bottom + 5)).toBeLessThan(la(zone.top - 5))
  const chase = (eye: number) => { const rng = createRng(8), h = prepareHitter({ ...ctx.batter, bat: { ...ctx.batter.bat, eye } }, false); let n = 0; for (let i = 0; i < 4000; i++) n += swingChance(h, { x: zone.halfW + 14, z: 75, late: 0 }, th, zone, 1, 0, rng); return n }
  expect(chase(65)).toBeLessThan(chase(35))
})
