import { expect, test } from 'vitest'
import { simulateGame, type TeamGameSide } from '../../src/sim/game'
import { resolveContact, styleMods, type PaContext } from '../../src/sim/pa'
import { createRng } from '../../src/sim/rng'
import { BASE_DIST } from '../../src/sim/styles'
import { indoor, makeSide, styledBatter, styledPitcher } from './fixtures'

const mk = (fielders?: PaContext['fielders'], defenseFielding = 50): PaContext => ({
  batter: { ...styledBatter('gap'), dist: { ...BASE_DIST } }, pitcher: { ...styledPitcher('flyball'), dist: { ...BASE_DIST } },
  defenseFielding, weather: indoor, clutch: false, timesFaced: 1, guessTarget: null, postseason: false, fielders,
})
const hitRate = (ctx: PaContext, n = 40000) => {
  const rng = createRng(2), ms = styleMods(ctx); let hit = 0, bip = 0
  for (let i = 0; i < n; i++) { const r = resolveContact(ctx, ms, rng, 4); if (r.outcome === 'HR') continue; bip++; if (['1B', '2B', '3B'].includes(r.outcome)) hit++ }
  return hit / bip
}

test('타구를 맡은 야수의 수비력이 안타 확률에 쓰인다: 유격수·2루수가 좋으면 센터라인·3유간 쪽 안타가 줄어든다', () => {
  const all = (v: number) => ({ '1B': v, '2B': v, '3B': v, SS: v, LF: v, CF: v, RF: v, C: v })
  expect(hitRate(mk(all(80)))).toBeLessThan(hitRate(mk(all(20))) - 0.015)   // 물리 엔진: 수비력은 반응·송구 준비에 들어가고(주력은 따로) 효과가 옛 엔진보다 작다
  const mid = (v: number) => ({ ...all(50), SS: v, '2B': v })
  expect(hitRate(mk(mid(80)))).toBeLessThan(hitRate(mk(mid(20))) - 0.004) // 내야 가운데만 바꿔도 달라진다
  const corner = (v: number) => ({ ...all(50), LF: v, RF: v, C: v })
  expect(Math.abs(hitRate(mk(corner(80)), 20000) - hitRate(mk(all(50)), 20000))).toBeLessThan(0.02) // 맡지 않는 구역의 야수는 영향이 작다
  expect(hitRate(mk(undefined, 80))).toBeLessThan(hitRate(mk(undefined, 20))) // 위치별 수비력이 없으면 팀 평균을 쓴다
})

const sideWith = (seed: number, id: string, fielding: number): TeamGameSide => {
  const s = makeSide(createRng(seed), id, { mean: 50 })
  for (const l of s.lineup) l.player.bat = { ...l.player.bat, fielding }
  return s
}

test('수비 기록: 기회·아웃·실책·풋아웃·보살이 앞뒤가 맞고, 기대 아웃은 실제와 맞으며, 수비가 좋으면 처리율이 오른다', () => {
  const run = (fielding: number) => {
    const home = sideWith(1, 'LAD', fielding), away = sideWith(2, 'SF', 50), rng = createRng(7)
    const t = { opp: 0, out: 0, xo: 0, e: 0, po: 0, a: 0, k: 0, eBat: 0, outs: 0, runsAgainst: 0 }
    for (let i = 0; i < 900; i++) {
      const g = simulateGame({ home, away, weather: indoor, postseason: false }, rng)
      t.runsAgainst += g.awayRuns
      for (const byPos of Object.values(g.fielding ?? {})) for (const l of Object.values(byPos)) {
        expect(l.out + l.e).toBeLessThanOrEqual(l.opp); expect(l.xo).toBeLessThanOrEqual(l.opp)
        t.opp += l.opp; t.out += l.out; t.xo += l.xo; t.e += l.e; t.po += l.po; t.a += l.a
      }
      for (const l of Object.values(g.batting)) { t.k += l.k; t.eBat += l.e ?? 0 }
      for (const l of Object.values(g.pitching)) t.outs += l.outs
    }
    return t
  }
  const mid = run(50)
  expect(mid.e).toBe(mid.eBat) // 실책은 타자 쪽 기록과 같다
  expect(mid.po).toBeGreaterThan(mid.outs * 0.98); expect(mid.po).toBeLessThanOrEqual(mid.outs) // 풋아웃은 아웃 수와 거의 같다(번트·일부 아웃만 빠짐)
  expect(mid.a).toBeGreaterThan(mid.outs * 0.15)
  expect(Math.abs(mid.out / mid.xo - 1)).toBeLessThan(0.04) // 평균 수비력 팀의 아웃은 기대 아웃과 비슷하다
  const good = run(75), bad = run(25)
  expect(good.out / good.opp).toBeGreaterThan(bad.out / bad.opp + 0.015)   // 차이는 약 2%p
  expect(good.out / good.xo).toBeGreaterThan(1.01); expect(bad.out / bad.xo).toBeLessThan(0.99)
  expect(good.runsAgainst).toBeLessThan(bad.runsAgainst)
}, 120000)

test('진루: 추가 진루 기회·성공·주루사가 기록되고, 어깨가 좋은 수비는 진루를 막는다. 도루 저지·견제사도 풋아웃·보살이 붙는다', () => {
  const run = (arm: number) => {
    const home = sideWith(1, 'LAD', 50), away = sideWith(2, 'SF', 50), rng = createRng(11)
    for (const l of home.lineup) l.player.bat = { ...l.player.bat, arm }
    const t = { xbo: 0, xb: 0, oob: 0, ast: 0, cs: 0, csA: 0, catcherA: 0, a: 0 }
    for (let i = 0; i < 700; i++) {
      const g = simulateGame({ home, away, weather: indoor, postseason: false }, rng)
      for (const [id, l] of Object.entries(g.batting)) {
        if (home.lineup.some(x => x.player.id === id)) { t.ast += l.ast ?? 0; t.csA += l.csA ?? 0 } // 홈 수비의 보살·도루 저지
        else { t.xbo += l.xbo ?? 0; t.xb += l.xb ?? 0; t.oob += l.oob ?? 0; t.cs += l.cs } // 원정 주자의 진루
      }
      for (const [id, byPos] of Object.entries(g.fielding ?? {})) if (home.lineup.some(x => x.player.id === id)) t.a += Object.values(byPos).reduce((a, l) => a + l.a, 0)
    }
    return t
  }
  const weak = run(20), strong = run(80)
  expect(weak.xb + weak.oob).toBeLessThanOrEqual(weak.xbo)
  expect(weak.xbo).toBeGreaterThan(1500); expect(weak.xb / weak.xbo).toBeGreaterThan(0.3); expect(weak.xb / weak.xbo).toBeLessThan(0.55)
  expect(strong.xb / strong.xbo).toBeLessThan(weak.xb / weak.xbo) // 어깨가 좋으면 덜 간다
  expect(strong.oob / strong.xbo).toBeGreaterThan(weak.oob / weak.xbo) // 기회당 더 잡는다(어깨가 좋으면 주자가 덜 뛰어 개수는 비슷할 수 있다)
  expect(weak.oob).toBeGreaterThan(0)
  expect(strong.a).toBeGreaterThan(weak.a * 0.9) // 보살은 어깨 좋은 쪽이 같거나 많다
}, 120000)
