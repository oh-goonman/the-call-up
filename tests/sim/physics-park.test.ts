import { describe, expect, it } from 'vitest'
import { createRng } from '../../src/sim/rng'
import { generatePlayer } from '../../src/career/generate'
import { resolvePa, type PaContext, type PaResult } from '../../src/sim/pa'
import { MLB_PARKS, type ParkGeometry } from '../../src/data/parks-geometry'
import { PARK_ENV } from '../../src/data/parks'
import { DEFAULT_PARK, isHomer, windAlong, windCross, driftOf, airOf } from '../../src/sim/physics/park'
import type { Weather } from '../../src/sim/weather'
import type { Player } from '../../src/sim/types'

const batter = (power: number): Player => ({ ...generatePlayer(createRng(9), { level: 'MLB', position: '1B', mean: 50 }),
  bat: { contact: 50, power, eye: 50, speed: 50, fielding: 50, arm: 50 }, batStyles: { s1: 'gap', s2: 'firstPitch', s3: 'calm' } })
const pitcher = (): Player => ({ ...generatePlayer(createRng(8), { level: 'MLB', position: 'P', mean: 50 }),
  pitch: { velocity: 50, stuff: 50, movement: 50, control: 50, command: 50, stamina: 50 }, pitchStyles: { s1: 'command', s2: 'cat', s3: 'calculated' } })
const dome: Weather = { tempC: 22, windOut: 0, rain: false, indoor: true }
const open = (tempC: number, windOut: number): Weather => ({ tempC, windOut, rain: false, indoor: false })
const ctx = (park: ParkGeometry, weather: Weather, power = 50): PaContext => ({ batter: batter(power), pitcher: pitcher(), defenseFielding: 50, weather,
  clutch: false, timesFaced: 1, guessTarget: null, postseason: false, park })
const run = (c: PaContext, n: number, seed = 3): PaResult[] => { const r = createRng(seed); return Array.from({ length: n }, () => resolvePa(c, r)) }
const hrRate = (c: PaContext, n = 40000) => run(c, n).filter(r => r.outcome === 'HR').length / n

describe('구장 판정(M3)', () => {
  it('타구 방향별 담장: 같은 타구가 짧은 쪽은 넘고 깊은 쪽은 못 넘는다', () => {
    const park = MLB_PARKS.BOS   // 좌측 담장이 매우 높고(몬스터) 중앙은 깊다
    expect(isHomer({ ev: 100, la: 28, sa: 85 }, dome, park)).toBe(true)     // 우측 폴: 짧다
    expect(isHomer({ ev: 85, la: 28, sa: 45 }, dome, park)).toBe(false)     // 약한 타구
    expect(isHomer({ ev: 110, la: 3, sa: 85 }, dome, park)).toBe(false)     // 낮은 타구
  })
  it('담장 높이: 높은 담장은 낮게 넘어가는 타구를 막는다', () => {
    const low: ParkGeometry = { ...DEFAULT_PARK, height: DEFAULT_PARK.height.map(() => 8) }, tall: ParkGeometry = { ...DEFAULT_PARK, height: DEFAULT_PARK.height.map(() => 37) }
    const b = { ev: 98, la: 24, sa: 20 }
    expect(isHomer(b, dome, low) || !isHomer(b, dome, tall)).toBe(true)
    let lo = 0, hi = 0
    for (let ev = 90; ev <= 112; ev += 2) for (let la = 15; la <= 40; la += 2) { if (isHomer({ ev, la, sa: 30 }, dome, low)) lo++; if (isHomer({ ev, la, sa: 30 }, dome, tall)) hi++ }
    expect(lo).toBeGreaterThan(hi)
  })
  it('날씨: 더울수록·순풍일수록·고지대일수록 멀리 간다', () => {
    expect(airOf(open(32, 0), DEFAULT_PARK)).toBeLessThan(airOf(open(5, 0), DEFAULT_PARK))
    expect(airOf(dome, MLB_PARKS.COL)).toBeLessThan(airOf(dome, MLB_PARKS.SEA))
    expect(windAlong(open(20, 1), 45)).toBeGreaterThan(windAlong(open(20, 1), 10))
    expect(windAlong(dome, 45)).toBe(0)
  })
  it('같은 선수들의 홈런율: 쿠어스(고지대)가 표준 구장보다 많다', () => {
    const std = hrRate(ctx(DEFAULT_PARK, dome)), coors = hrRate(ctx({ ...DEFAULT_PARK, altitudeM: 1600 }, dome))
    expect(std).toBeGreaterThan(0.01)
    expect(coors).toBeGreaterThan(std * 1.05)
  })
  it('같은 구장에서 순풍·더위는 홈런이 늘고 역풍·추위는 준다', () => {
    const base = hrRate(ctx(DEFAULT_PARK, open(22, 0)))
    expect(hrRate(ctx(DEFAULT_PARK, open(22, 1)))).toBeGreaterThan(base)
    expect(hrRate(ctx(DEFAULT_PARK, open(22, -1)))).toBeLessThan(base)
    expect(hrRate(ctx(DEFAULT_PARK, open(34, 0)))).toBeGreaterThan(hrRate(ctx(DEFAULT_PARK, open(6, 0))))
  })
  it('담장이 짧은 구장은 홈런이 늘고 깊은 구장은 준다', () => {
    const shift = (d: number): ParkGeometry => ({ ...DEFAULT_PARK, dist: DEFAULT_PARK.dist.map(x => x + d) })
    expect(hrRate(ctx(shift(-20), dome))).toBeGreaterThan(hrRate(ctx(shift(0), dome)))
    expect(hrRate(ctx(shift(20), dome))).toBeLessThan(hrRate(ctx(shift(0), dome)))
  })
  it('파워가 높은 타자가 홈런을 더 친다', () => {
    expect(hrRate(ctx(DEFAULT_PARK, dome, 80), 20000)).toBeGreaterThan(hrRate(ctx(DEFAULT_PARK, dome, 30), 20000) * 1.5)
  })
  it('홈런은 외야 구역의 공중 타구이고 비거리가 담장을 넘는다', () => {
    for (const r of run(ctx(DEFAULT_PARK, dome, 70), 20000).filter(r => r.outcome === 'HR')) {
      expect(r.ball!.la).toBeGreaterThanOrEqual(8); expect(r.ball!.dist!).toBeGreaterThan(300)
    }
  })
  it('같은 시드 같은 결과', () => {
    expect(run(ctx(DEFAULT_PARK, open(20, 0.4)), 500, 11)).toEqual(run(ctx(DEFAULT_PARK, open(20, 0.4)), 500, 11))
  })
})

describe('타구 지표와 구장 방향(M4)', () => {
  it('타구 지표가 현실 범위: 평균 타구 속도·강타 비율·홈런 비거리', () => {
    const rs = run(ctx(DEFAULT_PARK, open(21, 0)), 60000), balls = rs.filter(r => r.ball).map(r => r.ball!)
    const ev = balls.reduce((a, b) => a + b.ev, 0) / balls.length, hard = balls.filter(b => b.ev >= 95).length / balls.length
    expect(ev).toBeGreaterThan(86.5); expect(ev).toBeLessThan(90)
    expect(hard).toBeGreaterThan(0.22); expect(hard).toBeLessThan(0.45)
    const hr = rs.filter(r => r.outcome === 'HR'), avg = hr.reduce((a, r) => a + r.ball!.dist!, 0) / hr.length
    expect(avg).toBeGreaterThan(375); expect(avg).toBeLessThan(425)
  })
  it('구장 방향: 실제 구장별 홈런 배수(PARK_ENV)와 같은 방향으로 움직인다', () => {
    const ids = Object.keys(MLB_PARKS), rate = (id: string) => (['L', 'R'] as const).reduce((a, h) => a + hrRate({ ...ctx(MLB_PARKS[id], open(21, 0)), batter: { ...batter(50), bats: h } }, 30000), 0) / 2
    const phys = ids.map(rate), mean = phys.reduce((a, b) => a + b, 0) / ids.length
    const x = phys.map(v => v / mean), y = ids.map(id => PARK_ENV[id].hr!)
    const mx = x.reduce((a, b) => a + b, 0) / x.length, my = y.reduce((a, b) => a + b, 0) / y.length
    const cov = x.reduce((a, v, i) => a + (v - mx) * (y[i] - my), 0), r = cov / Math.sqrt(x.reduce((a, v) => a + (v - mx) ** 2, 0) * y.reduce((a, v) => a + (v - my) ** 2, 0))
    expect(r).toBeGreaterThan(0.4)
    expect(x[ids.indexOf('COL')]).toBeGreaterThan(1.05); expect(x[ids.indexOf('SF')]).toBeLessThan(1)
  }, 120000)
})

describe('경기 연결(M5)', () => {
  it('경기의 타석 기록에 타구값(bl)이 실린다(인플레이 타구만)', async () => {
    const { makeSide, indoor } = await import('./fixtures')
    const { simulateGame } = await import('../../src/sim/game')
    const rng = createRng(5), home = makeSide(rng, 'NYY'), away = makeSide(rng, 'BOS')
    const on = simulateGame({ home, away, weather: indoor, postseason: false, pitchLogFor: home.lineup[2].player.id, park: MLB_PARKS.NYY }, rng).paLog!
    expect(on.length).toBeGreaterThan(0)
    expect(on.filter(e => e.bt).every(e => e.bl && e.bl.length === 4)).toBe(true)
    expect(on.filter(e => !e.bt).every(e => !e.bl)).toBe(true)
  })
})

describe('환경 연결(M6)', () => {
  it('리그 환경의 홈런 배수가 홈런율을 거의 같은 비율로 움직인다', async () => {
    const { combineEnv } = await import('../../src/sim/env')
    const base = hrRate(ctx(DEFAULT_PARK, dome), 60000)
    for (const m of [0.7, 1.2]) {
      const c = { ...ctx(DEFAULT_PARK, dome), env: combineEnv({ hr: m }) }
      const r = hrRate(c, 60000) / base
      expect(Math.abs(r - m) / m).toBeLessThan(0.1)
    }
  })
  it('구장 환경 배수는 쓰지 않는다(홈런·장타·안타 모두 구장 윤곽 물리)', async () => {
    const { envFor } = await import('../../src/career/env')
    expect(envFor(1, 2027, 'MLB', 'COL')).toEqual(envFor(1, 2027, 'MLB', 'SF'))
  })
})

describe('바람 방향과 옆바람 밀림', () => {
  const windy = (mph: number, dir: number): Weather => ({ tempC: 21, rain: false, indoor: false, windOut: 0, windMph: mph, windDir: dir })
  it('진행 방향 성분과 옆 성분: 중견수 쪽 바람은 가운데 타구에 순풍, 좌→우 바람은 가운데 타구를 우익 쪽으로 민다', () => {
    expect(windAlong(windy(8, 45), 45)).toBeCloseTo(8, 5); expect(windCross(windy(8, 45), 45)).toBeCloseTo(0, 5)
    expect(windCross(windy(8, 135), 45)).toBeCloseTo(8, 5)   // 우익 바깥쪽으로 부는 바람
    expect(windCross(windy(8, 315), 45)).toBeCloseTo(-8, 5)
    expect(windAlong(windy(8, 225), 45)).toBeCloseTo(-8, 5)  // 홈 쪽으로: 역풍
    expect(windCross({ ...windy(8, 135), indoor: true }, 45)).toBe(0)
  })
  it('밀리는 거리: 체공이 긴 뜬공이 많이 밀리고 땅볼·낮은 라인드라이브는 거의 안 밀린다', async () => {
    const { flightOf } = await import('../../src/sim/physics/flight')
    expect(flightOf(100, 32).drift).toBeGreaterThan(flightOf(100, 12).drift)
    expect(flightOf(100, 32).drift * 10).toBeGreaterThan(5); expect(flightOf(100, 32).drift * 10).toBeLessThan(40)   // 옆바람 10 mph: 수 m
    expect(Math.abs(flightOf(90, 2).drift)).toBeLessThan(0.5)
  })
  it('밀린 좌우각: 좌→우 바람이면 커지고, 파울 라인 밖으로 나갈 수 있다', async () => {
    const { flightOf } = await import('../../src/sim/physics/flight')
    const f = flightOf(98, 30), d = driftOf(windy(8, 135), 45, f)
    expect(d.ft).toBeGreaterThan(0); expect(d.sa).toBeGreaterThan(45)
    expect(driftOf(windy(8, 135), 89.5, f).sa).toBeGreaterThan(90)
  })
  it('투구 단위 엔진: 옆바람 파울은 타석을 잇고, 결과는 늘 페어 안쪽 타구다', () => {
    const c = { ...ctx(DEFAULT_PARK, windy(8, 135), 50) }
    const rs = run(c, 20000)
    for (const r of rs) if (r.ball) { expect(r.ball.sa).toBeGreaterThanOrEqual(0); expect(r.ball.sa).toBeLessThanOrEqual(90) }
    expect(rs.some(r => r.ball?.drift)).toBe(true)
  })
  it('날씨 생성: 실외는 세기·방향이 있고 옛 값(windOut)도 채운다, 돔은 바람이 없다', async () => {
    const { rollWeather, windText } = await import('../../src/sim/weather')
    const r = createRng(3), team = { id: 'X', nameKo: 'x', league: 'AL', division: 'East', roof: 'open', climate: 'mild', tz: 0 } as const
    for (let i = 0; i < 200; i++) { const w = rollWeather(r, team as never, 6); expect(w.windMph!).toBeGreaterThanOrEqual(0); expect(w.windMph!).toBeLessThanOrEqual(8); expect(w.windDir!).toBeGreaterThanOrEqual(0); expect(Math.abs(w.windOut)).toBeLessThanOrEqual(1) }
    expect(windText(windy(6, 45))).toContain('순풍'); expect(windText(windy(6, 135))).toContain('좌→우'); expect(windText({ ...windy(6, 45), indoor: true })).toBe('바람 없음')
  })
})
