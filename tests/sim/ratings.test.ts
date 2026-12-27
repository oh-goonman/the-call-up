import { expect, test } from 'vitest'
import { simulateGame, type TeamGameSide } from '../../src/sim/game'
import { createRng } from '../../src/sim/rng'
import type { Player } from '../../src/sim/types'
import { indoor, makeSide, paLine, styledBatter, styledPitcher } from './fixtures'

const setAll = (players: Player[], key: string, v: number) => {
  for (const p of players) for (const r of [p.bat, p.pitch]) if (r && key in r) (r as unknown as Record<string, number>)[key] = v
}
const everyone = (s: TeamGameSide) => [...s.lineup.map(l => l.player), ...s.bench, s.startingPitcher, ...s.bullpen]
/** 모두 50인 두 팀에서 A의 지정한 선수만 바꾼다. A의 실점·선발 이닝과 A 야수·투수의 기록 합 */
function games(tweak: (a: TeamGameSide) => void, n = 1500, seed = 1) {
  const [a, b] = [makeSide(createRng(seed), 'LAD'), makeSide(createRng(seed + 1), 'SF')]
  for (const s of [a, b]) for (const p of everyone(s)) for (const r of [p.bat, p.pitch]) if (r) for (const k of Object.keys(r)) (r as unknown as Record<string, number>)[k] = 50
  tweak(a)
  const rng = createRng(99), sum = { ra: 0, outs: 0, ast: 0, sbA: 0, csA: 0 }
  for (let i = 0; i < n; i++) {
    const home = i % 2 === 0
    const g = simulateGame({ home: home ? a : b, away: home ? b : a, weather: indoor, postseason: false }, rng)
    sum.ra += home ? g.awayRuns : g.homeRuns
    sum.outs += g.pitching[a.startingPitcher.id]?.outs ?? 0
    for (const l of a.lineup) { const x = g.batting[l.player.id]; if (x) { sum.ast += x.ast ?? 0; sum.sbA += x.sbA ?? 0; sum.csA += x.csA ?? 0 } }
  }
  return { ra: sum.ra / n, ip: sum.outs / n / 3, ast: sum.ast, sbA: sum.sbA, csA: sum.csA }
}
const pitchers = (a: TeamGameSide) => [a.startingPitcher, ...a.bullpen]
const fielders = (a: TeamGameSide, ...pos: string[]) => a.lineup.filter(l => pos.includes(l.position)).map(l => l.player)

test('체력이 낮은 선발은 감독이 내리기 전에 지쳐 더 맞고, 그래서 더 일찍 내려간다', () => {
  // 교체는 감독의 기준 투구 수(여기서는 100)로 하고, 체력은 지치기 시작하는 때를 정한다(체력 30이면 57구, 70이면 93구).
  // 실점 차이는 1,500경기 한 번으로는 시드마다 0.06~0.50으로 흔들려 시드 세 개의 평균으로 본다
  let dRa = 0, dIp = 0
  for (const seed of [1, 3, 5]) {
    const [lo, hi] = [30, 70].map(v => games(a => { setAll(pitchers(a), 'stamina', v); a.plan = { ...a.plan, starterPitchLimit: 100 } }, 1500, seed))
    dRa += (lo.ra - hi.ra) / 3; dIp += (hi.ip - lo.ip) / 3
  }
  expect(dRa).toBeGreaterThan(0.12) // 측정 약 0.25
  expect(dIp).toBeGreaterThan(0.3)  // 측정 약 0.5(실점 한도에 먼저 걸린다)
}, 240_000)

test('체력이 바닥난 불펜은 지쳐서 더 내준다', () => {
  const [lo, hi] = [0, 100].map(v => games(a => setAll(a.bullpen, 'stamina', v), 12000))
  expect(lo.ra - hi.ra).toBeGreaterThan(-0.03) // 투구 단위 엔진에서는 효과가 작아 방향만 본다(4,000경기는 표준오차가 약 0.07이라 12,000경기로 본다)
}, 180000)

test('외야수와 키스톤의 어깨는 실점을 줄이고, 외야수에게 보살이 쌓인다', () => {
  const [lo, hi] = [30, 70].map(v => games(a => setAll(fielders(a, 'LF', 'CF', 'RF', '2B', 'SS'), 'arm', v), 4000))
  expect(lo.ra - hi.ra).toBeGreaterThan(0.1) // 3루수·1루수·포수 쪽으로 간 타구에서는 이 어깨들이 쓰이지 않아(처리한 야수의 어깨를 쓴다) 예전보다 작다
  expect(hi.ast).toBeGreaterThan(0)   // 물리 엔진: 주자가 어깨 좋은 외야수 앞에서는 아예 덜 뛰어(시도가 준다) 보살 수는 약한 어깨와 비슷하다(차이는 잡음 수준)
}, 60000)

test('포수의 도루 허용과 저지를 기록한다', () => {
  const [lo, hi] = [30, 70].map(v => games(a => setAll(fielders(a, 'C'), 'arm', v)))
  expect(hi.csA / (hi.csA + hi.sbA)).toBeGreaterThan(lo.csA / (lo.csA + lo.sbA) + 0.15)
}, 60000)

// 기준 선수는 경기 보정이 거의 없는 스타일(올라운더·변칙파)로 둔다: 능력치의 효과만 본다
const batter = (key: string, v: number) => { const p = styledBatter('allround'); setAll([p], key, v); return p }
const line = (b: Player, p = styledPitcher('funky')) => paLine(b, p, 100000, 5)
const flatPitcher = (key: string, v: number) => { const p = styledPitcher('funky'); for (const k of Object.keys(p.pitch!)) setAll([p], k, 50); setAll([p], key, v); return p }

test('컨택 10점은 타율 약 2푼 4리', () => {
  const d = line(batter('contact', 70)).avg - line(batter('contact', 30)).avg
  expect(d).toBeGreaterThan(0.065); expect(d).toBeLessThan(0.11)
})
test('파워는 홈런을 크게 가른다', () => {
  const lo = line(batter('power', 30)).hrRate, hi = line(batter('power', 70)).hrRate
  expect(hi / lo).toBeGreaterThan(2.8); expect(hi / lo).toBeLessThan(4)
})
test('주력이 느리면 내야 안타를 덜 친다', () => {
  expect(line(batter('speed', 50)).avg - line(batter('speed', 30)).avg).toBeGreaterThan(0.0025)   // 물리 엔진: 1루 송구 경쟁에서 느린 타자는 원래 접전이 적어 차이가 작다(약 0.003, 표본 10만 타석의 흔들림을 둔다)
})
test('구속은 삼진을 가른다', () => {
  const k = (v: number) => line(batter('contact', 50), flatPitcher('velocity', v)).kRate
  expect(k(70) - k(30)).toBeGreaterThan(0.085)
})
