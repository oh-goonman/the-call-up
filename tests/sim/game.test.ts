import { createRng } from '../../src/sim/rng'
import { generatePlayer } from '../../src/career/generate'
import { simulateGame, effectiveFielding, type TeamGameSide } from '../../src/sim/game'
import { makeSide, indoor } from '../support/sim'
import { NEUTRAL, type Env } from '../../src/sim/env'

test('1,000경기 모두 승자가 있고 끝난다', () => {
  const r = createRng(1)
  for (let i = 0; i < 1000; i++) {
    const g = simulateGame({ home: makeSide(r, 'LAD'), away: makeSide(r, 'SF'), weather: indoor, postseason: i % 2 === 0 }, r)
    expect(g.homeRuns).not.toBe(g.awayRuns); expect(g.innings).toBeGreaterThanOrEqual(9)
  }
})
test('기록 합이 맞는다: 팀 득점 = 타자 득점 합 = 상대 투수 실점 합', () => {
  const r = createRng(2)
  for (let i = 0; i < 200; i++) {
    const home = makeSide(r, 'LAD'), away = makeSide(r, 'SF')
    const g = simulateGame({ home, away, weather: indoor, postseason: false }, r)
    const ids = (s: TeamGameSide) => [...s.lineup.map(x => x.player), ...s.bench].map(p => p.id)
    const pids = (s: TeamGameSide) => [s.startingPitcher, ...s.bullpen].map(p => p.id)
    const sumR = (s: TeamGameSide) => ids(s).reduce((t, id) => t + (g.batting[id]?.r ?? 0), 0)
    const sumRA = (s: TeamGameSide) => pids(s).reduce((t, id) => t + (g.pitching[id]?.r ?? 0), 0)
    expect(sumR(home)).toBe(g.homeRuns); expect(sumRA(away)).toBe(g.homeRuns)
    expect(sumR(away)).toBe(g.awayRuns); expect(sumRA(home)).toBe(g.awayRuns)
  }
})
test('불펜과 벤치가 비어도 경기가 끝난다', () => {
  const r = createRng(3)
  for (let i = 0; i < 100; i++) {
    const g = simulateGame({ home: makeSide(r, 'LAD', { bullpen: 0, bench: 0 }), away: makeSide(r, 'SF', { bullpen: 0, bench: 0 }), weather: indoor, postseason: false }, r)
    expect(g.homeRuns).not.toBe(g.awayRuns)
  }
})
test('선발은 투구 수 한계 근처에서 내려간다', () => {
  const r = createRng(4)
  const counts: number[] = []
  for (let i = 0; i < 200; i++) {
    const home = makeSide(r, 'LAD'); home.plan = { ...home.plan, starterPitchLimit: 80, starterRunLimit: 8 }
    home.startingPitcher.pitch!.stamina = 99
    const g = simulateGame({ home, away: makeSide(r, 'SF'), weather: indoor, postseason: false }, r)
    counts.push(g.pitching[home.startingPitcher.id].pitches)
  }
  expect(Math.max(...counts)).toBeLessThanOrEqual(80 + 4 + 12) // 전통형은 무실점이면 4구 더 끌고, 교체는 타자 사이에만 하므로 한도 근처에서 시작한 타석은 끝까지 던진다
})
test('교체되어 나간 선수는 다시 타석에 서지 않는다', () => {
  const r = createRng(6)
  for (let i = 0; i < 50; i++) {
    const home = makeSide(r, 'LAD')
    const weak = home.lineup[0].player, strong = home.bench[0]
    weak.bat = { ...weak.bat, contact: 5, power: 5 }; strong.bat = { ...strong.bat, contact: 95, power: 95 }
    home.plan = { ...home.plan, pinch: { ...home.plan.pinch, fromInning: 1, maxRunDiff: 10, hitterIds: [strong.id] } }
    const g = simulateGame({ home, away: makeSide(r, 'SF'), weather: indoor, postseason: false }, r)
    expect(g.batting[weak.id]?.pa ?? 0).toBe(0)
    expect(g.batting[strong.id].pa).toBeGreaterThan(0)
  }
})
test('숙련도가 낮은 포지션에 서면 수비가 약해진다', () => {
  const p = generatePlayer(createRng(7), { level: 'MLB', position: 'SS' })
  expect(effectiveFielding(p, 'SS')).toBe(p.bat.fielding)
  expect(effectiveFielding(p, 'C')).toBeLessThan(effectiveFielding(p, '2B'))
  expect(effectiveFielding(p, 'DH')).toBe(0)
})
test('같은 시드 같은 경기', () => {
  const mk = () => { const r = createRng(5); return simulateGame({ home: makeSide(r, 'LAD'), away: makeSide(r, 'SF'), weather: indoor, postseason: false }, r) }
  expect(mk()).toEqual(mk())
})
test('홈런을 맞은 투수는 그만큼은 실점한다(타자가 앞서 다른 투수에게 출루했어도)', () => {
  const r = createRng(5), bad: string[] = []
  for (let i = 0; i < 1000; i++) {
    const g = simulateGame({ home: makeSide(r, 'LAD'), away: makeSide(r, 'SF'), weather: indoor, postseason: false }, r)
    for (const [id, l] of Object.entries(g.pitching)) if (l.r < l.hr) bad.push(`${i}:${id} ${l.hr}피홈런 ${l.r}실점`)
  }
  expect(bad.slice(0, 3)).toEqual([])
})
test('세부 기록의 합이 타자와 투수 쪽에서 같다', () => {
  const r = createRng(7)
  const bat: Record<string, number> = {}, pit: Record<string, number> = {}
  let qs = 0, ir = 0, irs = 0
  for (let i = 0; i < 300; i++) {
    const g = simulateGame({ home: makeSide(r, 'LAD'), away: makeSide(r, 'SF'), weather: indoor, postseason: false }, r)
    for (const l of Object.values(g.batting)) for (const [k, v] of Object.entries(l)) bat[k] = (bat[k] ?? 0) + v
    for (const l of Object.values(g.pitching)) {
      for (const [k, v] of Object.entries(l)) pit[k] = (pit[k] ?? 0) + v
      qs += l.qs ?? 0; ir += l.ir ?? 0; irs += l.irs ?? 0
      expect(l.irs ?? 0).toBeLessThanOrEqual(l.ir ?? 0)
    }
  }
  for (const k of ['rab', 'rh', 'gb', 'ld', 'fb', 'hard']) { expect(bat[k]).toBeGreaterThan(0); expect(bat[k]).toBe(pit[k]) }
  expect(bat.lab).toBeGreaterThan(0); expect(pit.lab).toBeGreaterThan(0); expect(bat.gidp).toBeGreaterThan(0)
  expect(qs).toBeGreaterThan(0); expect(irs).toBeGreaterThan(0); expect(irs).toBeLessThan(ir)
})

/** 두 팀 타자의 주력을 speed로 맞춘 300경기의 도루 시도 수 */
function attempts(speed: number, running?: { speed: number }, env?: Env): number {
  const r = createRng(11)
  let n = 0
  for (let i = 0; i < 300; i++) {
    const home = makeSide(r, 'LAD'), away = makeSide(r, 'SF')
    for (const s of [home, away]) for (const p of [...s.lineup.map(x => x.player), ...s.bench]) { p.bat.speed = speed; p.batStyles.s2 = 'guess'; delete p.batStyles.s5 }
    const g = simulateGame({ home, away, weather: indoor, postseason: false, running, env }, r)
    n += Object.values(g.batting).reduce((t, l) => t + l.sb + l.cs, 0)
  }
  return n
}
test('도루는 빠른 선수에게 몰린다: 느린 선수는 거의 뛰지 않는다', () => {
  const slow = attempts(35), average = attempts(50), fast = attempts(75)
  // 시도 확률은 주력 16점마다 두 배(성공률과 출루 차이도 더해진다): 15점 차이는 약 1.8배, 25점 차이는 약 3배
  expect(average / slow).toBeGreaterThan(1.5)
  expect(fast / average).toBeGreaterThan(2.5)
})
test('마이너는 그 레벨의 주력을 기준으로, 더 많이 뛴다', () => {
  expect(attempts(35, { speed: 35 }, { ...NEUTRAL, sb: 1.4 }) / attempts(50)).toBeGreaterThan(1.05) // 느리면 내야 안타도 덜 쳐 출루가 준다
})

/** 선발 투수의 평균 투구 수(200경기) */
function starterPitches(starterScale?: number): number {
  const r = createRng(21)
  let total = 0, n = 0
  for (let i = 0; i < 200; i++) {
    const home = makeSide(r, 'LAD'), away = makeSide(r, 'SF')
    const g = simulateGame({ home, away, weather: indoor, postseason: false, starterScale }, r)
    for (const s of [home, away]) { total += g.pitching[s.startingPitcher.id].pitches; n++ }
  }
  return total / n
}
test('마이너 선발은 투구 수 상한이 줄어 더 일찍 내려온다', () => {
  expect(starterPitches(0.8) / starterPitches()).toBeLessThan(0.9)
})
