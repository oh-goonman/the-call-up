import { afterAll, beforeAll, expect, test } from 'vitest'
import { resolvePa, type PaContext } from '../../src/sim/pa'
import { CELL_CLASS, CELLS, resolvePaPitches, type PitchRec } from '../../src/sim/pitch'
import { simulateGame } from '../../src/sim/game'
import { createRng } from '../../src/sim/rng'
import { BASE_DIST, PITCHER_STYLES } from '../../src/sim/styles'
import { indoor, makeSide, styledBatter, styledPitcher } from './fixtures'

// 투구 단위 엔진과 타석 단위 엔진을 같은 중립 선수로 견준다. 스타일의 삼진·볼넷 배수는 옛 엔진에만 있어서 잠시 끈다
const saved = { pa: PITCHER_STYLES.s1.flyball.pa, dist: PITCHER_STYLES.s1.flyball.dist, tempo: PITCHER_STYLES.s2.tempo.pa }
beforeAll(() => { PITCHER_STYLES.s1.flyball.pa = undefined; PITCHER_STYLES.s1.flyball.dist = undefined; PITCHER_STYLES.s2.tempo.pa = {} })
afterAll(() => { PITCHER_STYLES.s1.flyball.pa = saved.pa; PITCHER_STYLES.s1.flyball.dist = saved.dist; PITCHER_STYLES.s2.tempo.pa = saved.tempo })

const ctxWith = (pitch: Record<string, number> = {}): PaContext => {
  const batter = { ...styledBatter('gap'), dist: { ...BASE_DIST } }
  const pitcher = { ...styledPitcher('flyball'), pitchStyles: { s1: 'flyball', s2: 'tempo', s3: 'calculated' } as never, dist: { ...BASE_DIST } }
  pitcher.pitch = { velocity: 50, stuff: 50, movement: 50, control: 50, command: 50, stamina: 50, ...pitch }
  return { batter, pitcher, defenseFielding: 50, weather: indoor, clutch: false, timesFaced: 1, guessTarget: null, postseason: false }
}
function rates(fn: typeof resolvePa, ctx: PaContext, n = 100000, seed = 1) {
  const r = createRng(seed), c: Record<string, number> = {}; let pitches = 0
  for (let i = 0; i < n; i++) { const x = fn(ctx, r); c[x.outcome] = (c[x.outcome] ?? 0) + 1; pitches += x.pitches }
  const hits = (c['1B'] ?? 0) + (c['2B'] ?? 0) + (c['3B'] ?? 0) + (c.HR ?? 0)
  return { k: (c.K ?? 0) / n, bb: (c.BB ?? 0) / n, hr: (c.HR ?? 0) / n, pitches: pitches / n, avg: hits / (n - (c.BB ?? 0) - (c.HBP ?? 0)) }
}

test('25칸: 번호 7~9·12~14·17~19가 존이고 한가운데는 13번이다', () => {
  expect([...CELLS.heart, ...CELLS.edge].map(c => c + 1).sort((a, b) => a - b)).toEqual([7, 8, 9, 12, 13, 14, 17, 18, 19])
  expect(CELLS.heart[0] + 1).toBe(13)
  expect([CELLS.heart, CELLS.edge, CELLS.ring, CELLS.waste].map(l => l.length)).toEqual([1, 8, 12, 4])
  expect(CELL_CLASS.filter(c => c === 'off')).toHaveLength(1)
})

test('중립 선수의 결과가 타석 단위 엔진과 같다(삼진·볼넷·투구 수·홈런·타율)', () => {
  const old = rates(resolvePa, ctxWith()), now = rates(resolvePaPitches, ctxWith())
  const near = (a: number, b: number, tol: number) => expect(Math.abs(a / b - 1)).toBeLessThan(tol)
  near(now.k, old.k, 0.03); near(now.bb, old.bb, 0.06); near(now.pitches, old.pitches, 0.02); near(now.hr, old.hr, 0.07); near(now.avg, old.avg, 0.02)
}, 60000)

test('카운트 규칙: 볼 4개는 볼넷, 스트라이크 3개는 삼진이고, 2스트라이크 뒤의 파울은 삼진이 아니다', () => {
  const r = createRng(3), ctx = ctxWith()
  for (let i = 0; i < 4000; i++) {
    const log: PitchRec[] = [], res = resolvePaPitches(ctx, r, log), last = log.at(-1)!
    expect(res.pitches).toBe(log.length)
    expect(log.filter(x => x.kind === 'B').length).toBe(res.outcome === 'BB' ? 4 : res.balls)
    if (res.outcome === 'K') expect(['C', 'S']).toContain(last.kind)
    if (res.outcome === 'BB') expect(last.kind).toBe('B')
    expect(last.kind).not.toBe('F') // 파울로는 타석이 끝나지 않는다
    for (const x of log) { expect(x.b).toBeLessThanOrEqual(3); expect(x.s).toBeLessThanOrEqual(2) }
  }
})

test('커맨드가 낮으면 실투가 늘어 홈런이 늘고 삼진이 줄며, 제구가 낮으면 볼넷이 늘어난다', () => {
  const [lowCmd, highCmd] = [30, 70].map(v => rates(resolvePaPitches, ctxWith({ command: v }), 80000, 7))
  expect(lowCmd.hr).toBeGreaterThan(highCmd.hr * 1.1); expect(lowCmd.k).toBeLessThan(highCmd.k)
  const [lowCtl, highCtl] = [30, 70].map(v => rates(resolvePaPitches, ctxWith({ control: v }), 80000, 7))
  expect(lowCtl.bb).toBeGreaterThan(highCtl.bb * 1.5)
}, 60000)

test('같은 시드는 같은 결과이고 투구 기록은 칸 번호와 표시용 구속을 담는다', () => {
  const run = () => { const log: PitchRec[] = [], res = resolvePaPitches(ctxWith(), createRng(11), log); return { res, log } }
  expect(run()).toEqual(run())
  for (const x of run().log) { expect(x.cell).toBeGreaterThanOrEqual(0); expect(x.cell).toBeLessThanOrEqual(25); expect(x.mph).toBeGreaterThan(88); expect(x.mph).toBeLessThan(99) }
})

test('투구 단위 엔진으로 한 경기를 끝까지 돌리고, 지정한 선수의 투구 기록을 남긴다', () => {
  const home = makeSide(createRng(1), 'LAD'), away = makeSide(createRng(2), 'SF'), id = home.startingPitcher.id
  const g = simulateGame({ home, away, weather: indoor, postseason: false, engine: 'pitch', pitchLogFor: id }, createRng(5))
  expect(g.homeRuns + g.awayRuns).toBeGreaterThan(0)
  expect(g.pitchLog!.length).toBeGreaterThan(30)
  expect(g.pitchLog!.every(x => x.pitcherId === id || x.batterId === id)).toBe(true)
  expect(simulateGame({ home, away, weather: indoor, postseason: false }, createRng(5)).pitchLog).toBeUndefined()
})

test('투구 단위 엔진: 도루·폭투·번트·견제를 타석 안에서 처리해도 기록이 맞고 옛 엔진의 빈도와 비슷하다', () => {
  const sides = Array.from({ length: 6 }, (_, i) => makeSide(createRng(20 + i), 'LAD', { mean: 50 }))
  const run = (engine: 'pa' | 'pitch') => {
    const rng = createRng(9), t = { sb: 0, cs: 0, wp: 0, sh: 0, bf: 0, pa: 0 }
    for (let i = 0; i < 1500; i++) {
      const g = simulateGame({ home: sides[i % 6], away: sides[(i + 1 + (i % 5)) % 6], weather: indoor, postseason: false, engine }, rng)
      for (const l of Object.values(g.batting)) { t.sb += l.sb; t.cs += l.cs; t.sh += l.sh; t.pa += l.pa }
      for (const l of Object.values(g.pitching)) { t.wp += l.wp ?? 0; t.bf += l.bf }
    }
    return t
  }
  const old = run('pa'), now = run('pitch')
  expect(now.bf).toBe(now.pa) // 타석이 이어지지 않고 끝난 경우(3아웃·끝내기)는 타자·투수 어느 쪽에도 세지 않는다
  const near = (a: number, b: number, tol: number) => expect(Math.abs(a / b - 1)).toBeLessThan(tol)
  near(now.sb + now.cs, old.sb + old.cs, 0.2); near(now.wp, old.wp, 0.25); near(now.sh, old.sh, 0.4)
}, 120000)
