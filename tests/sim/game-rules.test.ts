import { createRng } from '../../src/sim/rng'
import { generatePlayer } from '../../src/career/generate'
import { simulateGame, advanceOnGroundOut, chargedPitcher } from '../../src/sim/game'
import type { Player } from '../../src/sim/types'
import { makeSide, indoor } from '../support/sim'

const r0 = createRng(99)
const [a, b, c] = [0, 1, 2].map(() => generatePlayer(r0, { level: 'MLB', position: 'SS' }))

test('땅볼 아웃: 1루 주자는 밀려서 2루로 간다', () => {
  const res = advanceOnGroundOut([a, null, null], createRng(1), () => 0)
  expect(res.bases).toEqual([null, a, null]); expect(res.scored).toEqual([])
})
test('땅볼 아웃: 만루면 모두 한 베이스씩 밀리고 3루 주자는 득점', () => {
  const res = advanceOnGroundOut([a, b, c], createRng(1), () => 0)
  expect(res.bases).toEqual([null, a, b]); expect(res.scored).toEqual([c])
})
test('땅볼 아웃: 밀리지 않는 3루 주자는 확률로만 득점', () => {
  const stay = advanceOnGroundOut([null, null, c], createRng(1), () => 0)
  expect(stay.bases).toEqual([null, null, c])
  const go = advanceOnGroundOut([null, null, c], createRng(1), () => 1)
  expect(go.scored).toEqual([c])
})
test('끝내기: 홈런이 아니면 결승점 1점 차로 끝난다', () => {
  const r = createRng(21)
  let walkOffs = 0
  for (let i = 0; i < 1500; i++) {
    const g = simulateGame({ home: makeSide(r, 'LAD'), away: makeSide(r, 'SF'), weather: indoor, postseason: false }, r)
    if (g.walkOff === 'other') { walkOffs++; expect(g.homeRuns - g.awayRuns).toBe(1) }
    if (g.walkOff === 'HR') { const m = g.homeRuns - g.awayRuns; expect(m).toBeGreaterThanOrEqual(1); expect(m).toBeLessThanOrEqual(4) }
  }
  expect(walkOffs).toBeGreaterThan(0)
})
test('마무리는 세이브 상황 9회에 등판한다', () => {
  const r = createRng(22)
  let saveSpots = 0, closerIn = 0
  for (let i = 0; i < 600; i++) {
    const home = makeSide(r, 'LAD')
    const g = simulateGame({ home, away: makeSide(r, 'SF'), weather: indoor, postseason: false }, r)
    const m = g.homeRuns - g.awayRuns
    if (g.innings === 9 && m >= 1 && m <= 3 && !g.walkOff) { saveSpots++; if (g.pitching[home.plan.closerId!]) closerIn++ }
  }
  expect(saveSpots).toBeGreaterThan(30)
  expect(closerIn / saveSpots).toBeGreaterThan(0.6)
})

test('chargedPitcher: 내보낸 투수가 있으면 그 투수, 없으면 현재 투수', () => {
  const [p1, p2, runner] = [0, 1, 2].map(() => generatePlayer(createRng(5), { level: 'MLB', position: 'P' }))
  const m = new Map<string, Player>([[runner.id, p1]])
  expect(chargedPitcher(m, runner, p2)).toBe(p1)
  expect(chargedPitcher(new Map(), runner, p2)).toBe(p2)
})

function pinchBatters(skill: number) {
  const r = createRng(31)
  const side = makeSide(r, 'LAD')
  const weak = (p: Player, v = 20): Player => ({ ...p, bat: { ...p.bat, contact: v, power: v } })
  side.lineup = side.lineup.map(s => ({ ...s, player: weak(s.player, s.position === 'DH' ? 99 : 20) })) // 지명타자는 누구나 대타 가능하므로 대체되지 않게 최강으로
  const star = { ...side.bench[0], bat: { ...side.bench[0].bat, contact: 99, power: 99 },
    posSkill: Object.fromEntries(['C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF'].map(k => [k, skill])) as Player['posSkill'] }
  side.bench = [star, ...side.bench.slice(1)]
  side.plan = { ...side.plan, pinch: { ...side.plan.pinch, fromInning: 1, maxRunDiff: 99, hitterIds: [star.id], runnerIds: [], defenseSubs: [] } }
  return { r, side, star }
}
const starPa = (skill: number) => {
  const { r, side, star } = pinchBatters(skill)
  let pa = 0
  for (let i = 0; i < 100; i++) pa += simulateGame({ home: side, away: makeSide(r, 'SF'), weather: indoor, postseason: false }, r).batting[star.id]?.pa ?? 0
  return pa
}
test('자격 없는 대타는 쓰지 않는다', () => {
  expect(starPa(0)).toBe(0)
  expect(starPa(100)).toBeGreaterThan(0)
})
test('몸에 맞는 볼은 투수 기록에 남는다', () => {
  const r = createRng(41)
  let bat = 0, pit = 0
  for (let i = 0; i < 200; i++) {
    const g = simulateGame({ home: makeSide(r, 'LAD'), away: makeSide(r, 'SF'), weather: indoor, postseason: false }, r)
    bat += Object.values(g.batting).reduce((a, l) => a + l.hbp, 0)
    pit += Object.values(g.pitching).reduce((a, l) => a + l.hbp, 0)
  }
  expect(bat).toBeGreaterThan(0)
  expect(pit).toBe(bat)
})

test('5회 이전에 선발이 내려가면 롱릴리프가 먼저 나온다', () => {
  const r = createRng(51)
  const home = makeSide(r, 'LAD')
  const long = home.bullpen[home.bullpen.length - 1].id
  home.startingPitcher = { ...home.startingPitcher, pitch: { ...home.startingPitcher.pitch!, stamina: 1 } }
  home.plan = { ...home.plan, starterRunLimit: 8, starterPitchLimit: 60, longReliefIds: [long] }
  const pen = new Set(home.bullpen.map(p => p.id))
  let early = 0
  for (let i = 0; i < 200; i++) {
    const g = simulateGame({ home, away: makeSide(r, 'SF'), weather: indoor, postseason: false }, r)
    if (g.pitching[home.startingPitcher.id].outs >= 15) continue // 6회 이후에 내려간 경기는 제외
    early++
    expect(Object.keys(g.pitching).find(id => pen.has(id))).toBe(long)
  }
  expect(early).toBeGreaterThan(30)
})

function defenseGames(maxRunDiff: number, skill: number) {
  const r = createRng(61)
  const side = makeSide(r, 'LAD')
  const out = side.lineup.find(s => s.position === 'SS')!.player
  const sub: Player = { ...side.bench[0], posSkill: Object.fromEntries(['C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF'].map(k => [k, skill])) as Player['posSkill'] }
  side.bench = [sub, ...side.bench.slice(1)]
  side.plan = { ...side.plan, pinch: { fromInning: 1, maxRunDiff, hitterIds: [], runnerIds: [], defenseSubs: [{ outId: out.id, inId: sub.id }] } }
  let games = 0
  for (let i = 0; i < 100; i++)
    if ((simulateGame({ home: side, away: makeSide(r, 'SF'), weather: indoor, postseason: false }, r).fieldingChances[sub.id] ?? 0) > 0) games++
  return games
}
test('대수비는 fromInning부터, 이기고 점수 차가 maxRunDiff 이하일 때만', () => {
  expect(defenseGames(10, 100)).toBeGreaterThan(0)
  expect(defenseGames(0, 100)).toBe(0)
})
test('대수비 선수가 그 포지션을 볼 수 없으면 넣지 않는다', () => {
  expect(defenseGames(10, 0)).toBe(0)
})

test('대타로 들어가면 ph가 1', () => {
  const r = createRng(6)
  for (let i = 0; i < 50; i++) {
    const home = makeSide(r, 'LAD')
    const weak = home.lineup[0].player, strong = home.bench[0]
    weak.bat = { ...weak.bat, contact: 5, power: 5 }; strong.bat = { ...strong.bat, contact: 95, power: 95 }
    home.plan = { ...home.plan, pinch: { ...home.plan.pinch, fromInning: 1, maxRunDiff: 10, hitterIds: [strong.id] } }
    const g = simulateGame({ home, away: makeSide(r, 'SF'), weather: indoor, postseason: false }, r)
    expect(g.batting[strong.id].ph).toBe(1)
    for (const s of home.lineup) expect(g.batting[s.player.id]?.ph ?? 0).toBe(0)
  }
})

test('타석 없이 나온 대주자·대수비도 타자 기록이 남는다', () => {
  const r = createRng(72)
  const side = makeSide(r, 'LAD')
  side.lineup = side.lineup.map(s => ({ ...s, player: { ...s.player, bat: { ...s.player.bat, speed: 1 } } }))
  const [runner, glove] = side.bench
  const sub: Player = { ...glove, bat: { ...glove.bat, speed: 1 }, posSkill: { ...glove.posSkill, SS: 100 } as Player['posSkill'] }
  const fast: Player = { ...runner, bat: { ...runner.bat, speed: 99 } }
  side.bench = [fast, sub]
  const out = side.lineup.find(s => s.position === 'SS')!.player
  side.plan = { ...side.plan, pinch: { fromInning: 1, maxRunDiff: 99, hitterIds: [], runnerIds: [fast.id], defenseSubs: [{ outId: out.id, inId: sub.id }] } }
  const idle = new Set<string>()
  for (let i = 0; i < 1500; i++) {
    const g = simulateGame({ home: side, away: makeSide(r, 'SF'), weather: indoor, postseason: false }, r)
    for (const id of [fast.id, sub.id]) {
      const l = g.batting[id]
      if (l && Object.values(l).every(v => v === 0)) idle.add(id)
    }
  }
  expect([...idle].sort()).toEqual([fast.id, sub.id].sort())
})

/** 타선은 50, 7번만 40. 벤치 첫 선수만 대타 후보 */
function benchBat(v: number) {
  const r = createRng(12)
  const side = makeSide(r, 'LAD')
  const set = (p: Player, x: number): Player => ({ ...p, bat: { ...p.bat, contact: x, power: x } })
  side.lineup = side.lineup.map((s, i) => ({ ...s, player: set(s.player, i === 6 ? 40 : 50) }))
  const anywhere = Object.fromEntries(['C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF'].map(k => [k, 100])) as Player['posSkill']
  const sub: Player = { ...set(side.bench[0], v), posSkill: anywhere }
  side.bench = [sub]
  side.plan = { ...side.plan, pinch: { ...side.plan.pinch, fromInning: 7, maxRunDiff: 99, hitterIds: [sub.id], runnerIds: [], defenseSubs: [] } }
  let games = 0
  for (let i = 0; i < 100; i++) if ((simulateGame({ home: side, away: makeSide(r, 'SF'), weather: indoor, postseason: false }, r).batting[sub.id]?.ph ?? 0) > 0) games++
  return games
}
test('조금 모자란 벤치 타자도 하위 타선의 가장 약한 타자 대신 대타로 나간다', () => {
  expect(benchBat(36)).toBeGreaterThan(50) // 40보다 4 낮다
  expect(benchBat(30)).toBe(0)             // 10 낮으면 안 나간다
})

test('콜드게임: 크게 벌어지면 9회 전에 끝난다(WBC)', () => {
  const r = createRng(5)
  let early = 0
  for (let i = 0; i < 300; i++) {
    const g = simulateGame({ home: makeSide(r, 'LAD', { mean: 75 }), away: makeSide(r, 'SF', { mean: 25 }), weather: indoor, postseason: false, mercy: true }, r)
    if (g.innings < 9) { early++; expect(Math.abs(g.homeRuns - g.awayRuns)).toBeGreaterThanOrEqual(10); expect(g.innings).toBeGreaterThanOrEqual(5) }
  }
  expect(early).toBeGreaterThan(0)
})
test('투구 수 제한: 선발은 제한을 넘기면 타석이 끝나고 바뀐다', () => {
  const r = createRng(7)
  for (let i = 0; i < 100; i++) {
    const home = makeSide(r, 'LAD'), away = makeSide(r, 'SF')
    const g = simulateGame({ home, away, weather: indoor, postseason: false, pitchMax: 40 }, r)
    for (const s of [home, away]) expect(g.pitching[s.startingPitcher.id].pitches).toBeLessThan(40 + 16) // 교체는 타자 사이에만 하므로 한도 근처에서 시작한 타석이 2스트라이크 파울로 길어질 수 있다
  }
})
