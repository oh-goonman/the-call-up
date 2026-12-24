import { describe, expect, it } from 'vitest'
import { AVG_MAN, FIELD_K, outChance, ALIGN, type Men } from '../../src/sim/physics/field'
import { flightOf } from '../../src/sim/physics/flight'
import type { Ball } from '../../src/sim/physics/batted'
import type { FieldPosition } from '../../src/sim/types'

const men = (m: Partial<typeof AVG_MAN>): Men => Object.fromEntries(Object.keys(ALIGN).map(p => [p, { ...AVG_MAN, ...m }]))
const air = (ev: number, la: number, sa: number): Ball => ({ ev, ev0: ev, la, sa, flight0: flightOf(ev, la, 1, 0) })
const gb = (ev: number, sa: number): Ball => ({ ev, ev0: ev, la: -8, sa })
const oc = (b: Ball, zone: Parameters<typeof outChance>[1], m: Men = men({}), bs = 50, wall = 400) => outChance(b, zone, m, bs, wall)!

describe('수비 물리: 도달 판정', () => {
  it('칸 정규화 배수가 지나치게 크지 않다', () => {
    for (const [k, v] of Object.entries(FIELD_K)) if (!k.startsWith('PU')) { expect(v, k).toBeGreaterThan(0.5); expect(v, k).toBeLessThan(2.2) }
  })
  it('포수 앞 구역은 계산하지 않는다', () => {
    expect(outChance(gb(70, 45), 'C', men({}), 50, 400)).toBeNull()
  })
  it('땅볼: 강하게 맞을수록 아웃이 줄고, 정면이 갭보다 아웃이 많다', () => {
    expect(oc(gb(60, 38), 'G36')).toBeGreaterThan(oc(gb(100, 38), 'G36'))
    expect(oc(gb(85, 28), 'SS')).toBeGreaterThan(oc(gb(85, 45), 'GM'))
  })
  it('땅볼: 야수 주력·수비력·어깨가 높고 타자 주력이 낮을수록 아웃이 늘어난다', () => {
    const b = gb(88, 36)
    expect(oc(b, 'G36', men({ speed: 80 }))).toBeGreaterThan(oc(b, 'G36', men({ speed: 20 })))
    expect(oc(b, 'G36', men({ fielding: 80 }))).toBeGreaterThan(oc(b, 'G36', men({ fielding: 20 })))
    const slow = gb(60, 30)
    expect(oc(slow, 'SS', men({ arm: 80 }))).toBeGreaterThanOrEqual(oc(slow, 'SS', men({ arm: 20 })))
    const mid = gb(80, 33)
    expect(oc(mid, 'G36', men({}), 20)).toBeGreaterThan(oc(mid, 'G36', men({}), 85))   // 빠른 타자는 내야 안타가 는다
  })
  it('공중 타구: 체공이 길고 정면일수록 잡고, 갭·담장 앞 깊은 타구는 잘 못 잡는다', () => {
    expect(oc(air(95, 32, 45), 'CF')).toBeGreaterThan(oc(air(98, 22, 35), 'LC'))
    expect(oc(air(92, 35, 45), 'CF', men({ speed: 85 }))).toBeGreaterThanOrEqual(oc(air(92, 35, 45), 'CF', men({ speed: 20 })))
    expect(oc(air(96, 30, 35), 'LC', men({ speed: 85, fielding: 85 }))).toBeGreaterThan(oc(air(96, 30, 35), 'LC', men({ speed: 20, fielding: 20 })))
  })
  it('높이 뜬 팝업은 거의 다 잡는다', () => {
    expect(oc(air(75, 65, 40), '2B')).toBeGreaterThan(0.9)
  })
  it('내야수 머리 위로 넘는 라인드라이브는 아웃이 아니다', () => {
    expect(oc(air(100, 22, 33), 'SS')).toBeLessThan(0.2)
  })
  it('같은 입력은 같은 결과', () => {
    const b = air(97, 28, 50)
    expect(oc(b, 'RC')).toBe(oc({ ...b }, 'RC'))
  })
  it('정렬: 모든 포지션이 있다', () => {
    expect(Object.keys(ALIGN).sort()).toEqual((['1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF'] as FieldPosition[]).sort())
  })
})
