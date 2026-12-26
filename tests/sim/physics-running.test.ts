import { describe, expect, it } from 'vitest'
import { AVG_MAN, ALIGN, type Men } from '../../src/sim/physics/field'
import { flightOf } from '../../src/sim/physics/flight'
import type { Ball } from '../../src/sim/physics/batted'
import { batterExtra, EXTRA_K, GROUND_K, groundAdvance, groundDoublePlay, pickoffMult, retrieve, runnerAdvance, runTime, stealEager, stealSafe, tagUp, throwTime } from '../../src/sim/physics/running'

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
    expect(tagUp(air(95, 38, 45), AVG_MAN, 50, 'home').go).toBeGreaterThanOrEqual(tagUp(air(85, 50, 45), AVG_MAN, 50, 'home').go)
    expect(tagUp(air(95, 35, 45), { ...AVG_MAN, arm: 20 }, 50, 'home').go).toBeGreaterThanOrEqual(tagUp(air(95, 35, 45), { ...AVG_MAN, arm: 85 }, 50, 'home').go)
    expect(tagUp(air(95, 35, 45), AVG_MAN, 85, 'home').go).toBeGreaterThanOrEqual(tagUp(air(95, 35, 45), AVG_MAN, 20, 'home').go)
    for (const s of [20, 50, 85]) { const r = tagUp(air(90, 40, 45), AVG_MAN, s, 'home'); expect(r.go + r.out).toBeLessThanOrEqual(1.0001); expect(r.out).toBeGreaterThanOrEqual(0) }
  })
  it('칸 정규화 배수가 유한하고 0 이상', () => {
    for (const v of Object.values(EXTRA_K)) { expect(Number.isFinite(v.kx)).toBe(true); expect(v.kx).toBeGreaterThanOrEqual(0); expect(Number.isFinite(v.kt)).toBe(true) }
  })
})

describe('땅볼 아웃: 병살과 주자 진루', () => {
  it('정규화 배수가 유한하다', () => {
    for (const v of Object.values(GROUND_K)) { expect(Number.isFinite(v)).toBe(true); expect(v).toBeGreaterThan(0.2); expect(v).toBeLessThan(3) }
  })
  it('병살: 어깨·수비력 좋은 내야수, 느린 타자일수록 늘고, 값은 0~1', () => {
    const b = gb(85, 32), dp = (m: Men, bs = 50, rs = 50) => groundDoublePlay(b, m, 'SS', bs, rs)!
    expect(dp(men({ arm: 85, fielding: 85 }))).toBeGreaterThanOrEqual(dp(men({ arm: 20, fielding: 20 })))
    expect(dp(men(), 20)).toBeGreaterThanOrEqual(dp(men(), 85))
    for (const v of [dp(men()), dp(men({ arm: 15 }), 90), dp(men({ arm: 90 }), 15)]) { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(0.97) }
    expect(groundDoublePlay(b, men(), 'C', 50, 50)).toBeNull()
  })
  it('땅볼 진루: 약한 땅볼일수록, 빠른 주자일수록, 어깨 약한 야수일수록 간다', () => {
    const ga = (ev: number, rs = 50, arm = 50, from: 2 | 3 = 3) => groundAdvance(gb(ev, 30), men({ arm }), 'SS', rs, from)!
    expect(ga(55)).toBeGreaterThanOrEqual(ga(100)); expect(ga(75, 85)).toBeGreaterThanOrEqual(ga(75, 20)); expect(ga(75, 50, 20)).toBeGreaterThanOrEqual(ga(75, 50, 85))
    expect(ga(75, 50, 50, 2)).toBeGreaterThanOrEqual(0); expect(ga(75, 50, 50, 2)).toBeLessThanOrEqual(0.97)
  })
})

describe('도루와 견제', () => {
  const catcher = (m: Partial<typeof AVG_MAN>) => ({ ...AVG_MAN, ...m })
  it('도루 성공: 평균 배터리·평균 주자는 78%, 빠른 주자·약한 어깨·느린 구속일수록 높다', () => {
    expect(stealSafe(0, 50, AVG_MAN, 50)).toBeCloseTo(0.78, 2); expect(stealSafe(1, 50, AVG_MAN, 50)).toBeCloseTo(0.78, 2)
    expect(stealSafe(0, 85, AVG_MAN, 50)).toBeGreaterThan(stealSafe(0, 20, AVG_MAN, 50))
    expect(stealSafe(0, 50, catcher({ arm: 20 }), 50)).toBeGreaterThan(stealSafe(0, 50, catcher({ arm: 85 }), 50))
    expect(stealSafe(0, 50, catcher({ fielding: 20 }), 50)).toBeGreaterThan(stealSafe(0, 50, catcher({ fielding: 85 }), 50))
    expect(stealSafe(0, 50, AVG_MAN, 20)).toBeGreaterThan(stealSafe(0, 50, AVG_MAN, 85))
    for (const v of [stealSafe(0, 5, catcher({ arm: 99 }), 99), stealSafe(1, 99, catcher({ arm: 1 }), 1)]) { expect(v).toBeGreaterThanOrEqual(0.3); expect(v).toBeLessThanOrEqual(0.97) }
  })
  it('도루 시도: 약한 배터리일수록 더 달리고, 평균에서 평균 배수', () => {
    expect(stealEager(0, 50, AVG_MAN, 50)).toBeCloseTo(1.04, 2)
    expect(stealEager(0, 50, catcher({ arm: 20 }), 50)).toBeGreaterThan(stealEager(0, 50, catcher({ arm: 85 }), 50))
    expect(stealEager(0, 50, AVG_MAN, 20)).toBeGreaterThan(stealEager(0, 50, AVG_MAN, 85))
  })
  it('견제사: 평균에서 1, 수비력 좋은 1루수와 빠른 구속의 투수일수록 늘어난다', () => {
    expect(pickoffMult(50, 50, 50)).toBeCloseTo(1, 5)
    expect(pickoffMult(50, 50, 85)).toBeGreaterThan(pickoffMult(50, 50, 20))
    expect(pickoffMult(50, 85, 50)).toBeGreaterThan(pickoffMult(50, 20, 50))
    for (const v of [pickoffMult(99, 1, 1), pickoffMult(1, 99, 99)]) { expect(v).toBeGreaterThanOrEqual(0.2); expect(v).toBeLessThanOrEqual(4) }
  })
})

describe('담장 반발', () => {
  it('담장에 맞은 타구: 반발이 낮으면 공이 벽 밑에 남아 늦게 집고 장타가 늘며, 높으면 빨리 튀어나와 줄어든다', () => {
    const wallBall = air(101, 18, 30)   // 담장(330 ft) 앞까지 가는 라인드라이브
    const t = (b: 'low' | 'normal' | 'high') => retrieve(wallBall, 'LC', men(), 330, b).t
    expect(t('low')).toBeGreaterThan(t('normal')); expect(t('normal')).toBeGreaterThan(t('high'))
    const x = (b: 'low' | 'normal' | 'high') => batterExtra(wallBall, 'LC', men(), 50, 330, b).x2
    expect(x('low')).toBeGreaterThanOrEqual(x('high'))
  })
  it('담장에 닿지 않는 타구는 반발과 무관하다', () => {
    const short = air(80, 15, 45)
    expect(retrieve(short, 'CF', men(), 400, 'low').t).toBe(retrieve(short, 'CF', men(), 400, 'high').t)
  })
})

