import { createRng } from '../../src/sim/rng'
import { combineEnv, NEUTRAL } from '../../src/sim/env'
import { simulateGame } from '../../src/sim/game'
import { makeSide, indoor } from './fixtures'

test('환경을 곱해 합친다: 없으면 중립', () => {
  expect(combineEnv()).toEqual(NEUTRAL)
  expect(combineEnv({ hr: 2 }, { hr: 0.5, k: 1.2 }, undefined)).toEqual({ ...NEUTRAL, k: 1.2 })
  expect(combineEnv({ hr: 1.5 }, { hr: 1.2 }).hr).toBeCloseTo(1.8)
})

/** 같은 시드의 n경기에서 한 항목의 합 */
function total(n: number, env: Partial<typeof NEUTRAL> | undefined, pick: (l: { hr: number; k: number; bb: number; h: number; d: number; t: number }) => number): number {
  const r = createRng(21)
  let sum = 0
  for (let i = 0; i < n; i++) {
    const g = simulateGame({ home: makeSide(r, 'LAD'), away: makeSide(r, 'SF'), weather: indoor, postseason: false, env: env && { ...NEUTRAL, ...env } }, r)
    for (const l of Object.values(g.batting)) sum += pick(l)
  }
  return sum
}

test('중립 환경은 환경이 없을 때와 같은 결과다', () => {
  expect(total(60, NEUTRAL, l => l.h + l.hr * 7 + l.k * 13)).toBe(total(60, undefined, l => l.h + l.hr * 7 + l.k * 13))
})
test.each([
  ['hr', 1.5, (l: { hr: number }) => l.hr, 1.2],
  ['k', 1.4, (l: { k: number }) => l.k, 1.15],
  ['bb', 1.5, (l: { bb: number }) => l.bb, 1.2],
  ['hit', 1.2, (l: { h: number; hr: number }) => l.h - l.hr, 1.08],
  ['xbh', 1.4, (l: { d: number; t: number }) => l.d + l.t, 1.15],
] as const)('%s 배수를 올리면 그 항목이 늘어난다', (key, mult, pick, atLeast) => {
  const base = total(300, undefined, pick as never), up = total(300, { [key]: mult }, pick as never)   // 팀을 같은 난수로 만들어 갈라지므로 150경기는 흔들린다
  expect(up / base).toBeGreaterThan(atLeast)
})
test('도루 배수를 올리면 시도가 늘어난다', () => {
  const sb = (env?: Partial<typeof NEUTRAL>) => total(150, env, l => (l as unknown as { sb: number; cs: number }).sb + (l as unknown as { cs: number }).cs)
  expect(sb({ sb: 2 }) / sb()).toBeGreaterThan(1.5)
})
test('도루 배수가 커도 시도 확률의 상한은 그대로다', () => {
  const attempts = (sb: number) => {
    const r = createRng(21)
    const fast = (id: string) => {
      const s = makeSide(r, id)
      for (const p of [...s.lineup.map(x => x.player), ...s.bench]) p.bat.speed = 99   // 시도 확률이 배수 없이도 상한(STEAL.max)에 닿는 주력
      return s
    }
    let n = 0
    for (let i = 0; i < 150; i++) {
      const g = simulateGame({ home: fast('LAD'), away: fast('SF'), weather: indoor, postseason: false, env: { ...NEUTRAL, sb } }, r)
      for (const l of Object.values(g.batting)) n += l.sb + l.cs
    }
    return n
  }
  expect(attempts(4) / attempts(1)).toBeLessThan(1.15)
})
test('실책 배수를 올리면 실책이 늘어난다', () => {
  const errs = (env?: Partial<typeof NEUTRAL>) => total(150, env, l => (l as unknown as { e?: number }).e ?? 0)
  expect(errs({ err: 2 }) / errs()).toBeGreaterThan(1.5)
})

test('폭투·포일·보크: 배수를 올리면 늘고, 득점도 는다. 주자가 없으면 일어나지 않는다', () => {
  let wp0 = 0, wp3 = 0, runs0 = 0, runs3 = 0
  for (let i = 0; i < 400; i++) {
    for (const wp of [1, 3]) {
      const g = simulateGame({ home: makeSide(createRng(i), 'LAD'), away: makeSide(createRng(i + 999), 'SF'), weather: indoor, postseason: false, env: { ...NEUTRAL, wp } }, createRng(i + 5000)) // 같은 난수로 비교한다
      const n = Object.values(g.pitching).reduce((s, l) => s + (l.wp ?? 0), 0)
      if (wp === 1) { wp0 += n; runs0 += g.homeRuns + g.awayRuns } else { wp3 += n; runs3 += g.homeRuns + g.awayRuns }
    }
  }
  expect(wp0 / 400 / 2).toBeGreaterThan(0.15); expect(wp0 / 400 / 2).toBeLessThan(0.7) // 메이저 실제 팀 경기당 0.39
  expect(wp3 / wp0).toBeGreaterThan(2)
  expect(runs3).toBeGreaterThan(runs0)
})
