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
  expect(hitRate(mk(all(80)))).toBeLessThan(hitRate(mk(all(20))) - 0.03)
  const mid = (v: number) => ({ ...all(50), SS: v, '2B': v })
  expect(hitRate(mk(mid(80)))).toBeLessThan(hitRate(mk(mid(20))) - 0.01) // 내야 가운데만 바꿔도 달라진다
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
    for (let i = 0; i < 500; i++) {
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
  expect(mid.po).toBeGreaterThan(mid.outs * 0.95); expect(mid.po).toBeLessThanOrEqual(mid.outs + mid.k) // 풋아웃은 아웃 수 안팎(주자 아웃은 아직 없다)
  expect(mid.a).toBeGreaterThan(mid.outs * 0.15)
  expect(Math.abs(mid.out / mid.xo - 1)).toBeLessThan(0.04) // 평균 수비력 팀의 아웃은 기대 아웃과 비슷하다
  const good = run(75), bad = run(25)
  expect(good.out / good.opp).toBeGreaterThan(bad.out / bad.opp + 0.03)
  expect(good.out / good.xo).toBeGreaterThan(1.02); expect(bad.out / bad.xo).toBeLessThan(0.98)
  expect(good.runsAgainst).toBeLessThan(bad.runsAgainst)
}, 120000)
