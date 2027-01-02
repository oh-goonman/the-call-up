import { auditGame, type AuditTeam } from '../../src/sim/audit'
import { simulateGame, type GameResult, type TeamGameSide } from '../../src/sim/game'
import { createRng } from '../../src/sim/rng'
import { NEUTRAL } from '../../src/sim/env'
import { gameWatch, playDay } from '../../src/career/day'
import { newWorld } from '../support/career'
import { indoor, makeSide } from '../support/sim'

const team = (s: TeamGameSide): AuditTeam => ({ batters: [...s.lineup.map(x => x.player.id), ...s.bench.map(p => p.id)], pitchers: [s.startingPitcher.id, ...s.bullpen.map(p => p.id)] })

test('검사기: 아웃 없이 내려간 구원 투수는 부상일 때만 통과한다', () => {
  const rng = createRng(7), home = makeSide(rng, 'LAD'), away = makeSide(rng, 'SF')
  const r = simulateGame({ home, away, weather: indoor, postseason: false }, rng)
  const o = { home: team(home), away: team(away), byPitch: true }
  expect(auditGame(r, o)).toEqual([])
  // 원정 선발 다음에 아무도 못 잡고 내려간 투수를 끼워 넣는다(안타 하나는 다음 투수 몫에서 옮긴다)
  const ids = Object.keys(r.pitching).filter(id => o.away.pitchers.includes(id))
  const next = r.pitching[ids[1] ?? ids[0]]
  const fake = 'ghost', bent: GameResult = structuredClone(r)
  const entries = Object.entries(bent.pitching)
  const at = entries.findIndex(([id]) => id === ids[0]) + 1
  entries.splice(at, 0, [fake, { outs: 0, h: 1, r: 0, bb: 0, k: 0, hr: 0, hbp: 0, pitches: 4, bf: 1, w: 0, l: 0, sv: 0, hld: 0, cg: 0, sho: 0 }])
  bent.pitching = Object.fromEntries(entries)
  const moved = bent.pitching[ids[1] ?? ids[0]]; moved.h = next.h - 1; moved.bf = next.bf - 1
  const o2 = { ...o, away: { ...o.away, pitchers: [...o.away.pitchers, fake] } }
  expect(auditGame(bent, o2).some(x => x.startsWith('ghost: 아웃 없이 1타자만'))).toBe(true)
  expect(auditGame({ ...bent, hurt: [fake] }, o2).filter(x => x.startsWith('ghost'))).toEqual([])
})

test('검사기: 여러 조건(부상·7이닝·콜드·우천 중단·올스타 방식·포스트시즌·투구 수 제한)의 경기 기록이 규칙에 맞는다', () => {
  const rng = createRng(11), problems: string[] = []
  const sides = Array.from({ length: 6 }, (_, i) => makeSide(rng, `T${i}`))
  for (let i = 0; i < 600; i++) {
    const home = sides[i % 6], away = sides[(i + 1 + (i % 5)) % 6]
    const r = simulateGame({ home, away, weather: indoor, postseason: i % 7 === 0, pitchMax: i % 9 === 0 ? 65 : undefined, hurt: () => rng.next() < 0.01,
      innings: i % 4 === 0 ? 7 : undefined, mercy: i % 3 === 0, stopAfter: i % 10 === 0 ? 4 + (i % 4) : undefined, exhibition: i % 25 === 0 }, rng)
    problems.push(...auditGame(r, { home: team(home), away: team(away), byPitch: true }).map(x => `#${i} ${x}`))
  }
  expect(problems).toEqual([])
})

test('검사기: 실제 시즌(보직·오프너·순연·이어하기·부상 포함) 경기 기록이 규칙에 맞는다', () => {
  const w = newWorld(3), problems: string[] = []
  let n = 0
  gameWatch.fn = (r, home, away, g) => {
    n++
    problems.push(...auditGame(r, { home: team(home), away: team(away), byPitch: true, resume: g.resume }).map(x => `${g.level} ${g.home}-${g.away}: ${x}`))
  }
  try { for (let d = 0; d < 40; d++) playDay(w) } finally { delete gameWatch.fn }
  expect(n).toBeGreaterThan(1000)
  expect(problems.slice(0, 20)).toEqual([])
}, 120_000)

test('안타 때 실책은 안타를 그대로 두고 한 베이스를 더 보낸다(타점·자책점 없음)', () => {
  const rng = createRng(5), home = makeSide(rng, 'LAD'), away = makeSide(rng, 'SF'), problems: string[] = []
  let errors = 0, reached = 0, runs = 0, rbi = 0, unearned = 0
  for (let i = 0; i < 40; i++) {
    const r = simulateGame({ home, away, weather: indoor, postseason: false, box: true, env: { ...NEUTRAL, err: 8 } }, rng)
    problems.push(...auditGame(r, { home: team(home), away: team(away), byPitch: true }))
    for (const b of Object.values(r.batting)) { errors += b.e ?? 0; runs += b.r; rbi += b.rbi }
    for (const p of Object.values(r.pitching)) unearned += p.ur ?? 0
    reached += r.box!.pas.filter(x => x.o === 'E').length
  }
  expect(problems).toEqual([])
  expect(errors).toBeGreaterThan(reached * 1.2) // 타자가 실책으로 살지 않은 실책도 있다
  expect(rbi).toBeLessThan(runs); expect(unearned).toBeGreaterThan(0)
})
