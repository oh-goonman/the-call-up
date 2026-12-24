import { describe, expect, it } from 'vitest'
import { AVG_MAN, ALIGN, type Men } from '../../src/sim/physics/field'
import { flightOf } from '../../src/sim/physics/flight'
import type { Ball } from '../../src/sim/physics/batted'
import { batterExtra, EXTRA_K, retrieve, runnerAdvance, runTime, tagUp, throwTime } from '../../src/sim/physics/running'

const men = (m: Partial<typeof AVG_MAN> = {}): Men => Object.fromEntries(Object.keys(ALIGN).map(p => [p, { ...AVG_MAN, ...m }]))
const air = (ev: number, la: number, sa: number): Ball => ({ ev, ev0: ev, la, sa, flight0: flightOf(ev, la, 1, 0) })
const gb = (ev: number, sa: number): Ball => ({ ev, ev0: ev, la: -8, sa })

describe('주루·송구', () => {
  it('시간: 빠른 주자가 짧고, 먼 송구와 약한 어깨가 길다', () => {
    expect(runTime(80, 2)).toBeLessThan(runTime(20, 2)); expect(runTime(50, 3)).toBeGreaterThan(runTime(50, 2))
    expect(throwTime([0, 300], [0, 0], { ...AVG_MAN, arm: 80 })).toBeLessThan(throwTime([0, 300], [0, 0], { ...AVG_MAN, arm: 20 }))
    expect(throwTime([0, 300], [0, 0], AVG_MAN)).toBeGreaterThan(throwTime([0, 100], [0, 0], AVG_MAN))
  })
  it('공을 집는 시각: 깊은 타구와 먼 야수는 늦다', () => {
    expect(retrieve(air(98, 25, 45), 'CF', men(), 400).t).toBeGreaterThan(0)
    expect(retrieve(air(98, 25, 45), 'CF', men({ speed: 85 }), 400).t).toBeLessThanOrEqual(retrieve(air(98, 25, 45), 'CF', men({ speed: 15 }), 400).t)
  })
  it('타자: 담장 가까이 깊게 날아간 타구는 2루타 이상, 짧은 땅볼 안타는 아니다', () => {
    expect(batterExtra(air(104, 24, 20), 'LF', men(), 50, 330).x2).toBeGreaterThan(batterExtra(gb(88, 35), 'G36', men(), 50, 330).x2)
    expect(batterExtra(air(100, 22, 60), 'RC', men(), 85, 380).x2).toBeGreaterThan(batterExtra(air(100, 22, 60), 'RC', men(), 15, 380).x2)
    expect(batterExtra(air(100, 22, 60), 'RC', men({ arm: 15 }), 50, 380).x2).toBeGreaterThanOrEqual(batterExtra(air(100, 22, 60), 'RC', men({ arm: 85 }), 50, 380).x2)
  })
  it('주자: 빠를수록, 어깨 약한 야수일수록 더 가고, 깊을수록 더 간다', () => {
    const b = air(100, 20, 55), a = (speed: number, arm = 50) => runnerAdvance(b, 'RF', men({ arm }), speed, 380, 2, 'home')
    expect(a(85).go).toBeGreaterThanOrEqual(a(20).go); expect(a(50, 20).go).toBeGreaterThanOrEqual(a(50, 85).go)
    const shallow = runnerAdvance(air(85, 14, 55), 'RF', men(), 50, 380, 2, 'home')
    expect(runnerAdvance(air(102, 26, 60), 'RF', men(), 50, 380, 2, 'home').go).toBeGreaterThanOrEqual(shallow.go)
    for (const s of [20, 50, 85]) { const r = a(s); expect(r.go + r.out).toBeLessThanOrEqual(1.0001); expect(r.go).toBeGreaterThanOrEqual(0); expect(r.out).toBeGreaterThanOrEqual(0) }
  })
  it('태그업: 깊은 뜬공이 얕은 뜬공보다 잘 간다, 어깨 약한 야수일수록 잘 간다', () => {
    expect(tagUp(air(95, 38, 45), AVG_MAN, 50, 'home')).toBeGreaterThanOrEqual(tagUp(air(85, 50, 45), AVG_MAN, 50, 'home'))
    expect(tagUp(air(95, 35, 45), { ...AVG_MAN, arm: 20 }, 50, 'home')).toBeGreaterThanOrEqual(tagUp(air(95, 35, 45), { ...AVG_MAN, arm: 85 }, 50, 'home'))
    expect(tagUp(air(95, 35, 45), AVG_MAN, 85, 'home')).toBeGreaterThanOrEqual(tagUp(air(95, 35, 45), AVG_MAN, 20, 'home'))
  })
  it('칸 정규화 배수가 유한하고 0 이상', () => {
    for (const v of Object.values(EXTRA_K)) { expect(Number.isFinite(v.kx)).toBe(true); expect(v.kx).toBeGreaterThanOrEqual(0); expect(Number.isFinite(v.kt)).toBe(true) }
  })
})
