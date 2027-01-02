import { challenge, extraInning, newChallenges, wrongChance, type AbsContext, type ChallengeRec } from '../../src/sim/physics/challenge'
import { resolvePaPhysics } from '../../src/sim/physics/plate'
import { createRng } from '../../src/sim/rng'
import { simulateGame } from '../../src/sim/game'
import type { PitchRec } from '../../src/sim/pitch'
import { challengeText, pitchText } from '../../src/career/scout-view'
import { indoor, makeSide } from '../support/sim'

const at = (left = 2): AbsContext => ({ batting: { left }, fielding: { left }, inning: 5, diff: 0, scoring: false })
const even = { eye: 50, catcher: 50 }

test('MLB와 AAA에만 있고, 다 쓴 팀만 연장 이닝에 한 번 받는다', () => {
  expect(newChallenges('MLB')).toEqual({ left: 2 })
  expect(newChallenges('AAA')).toEqual({ left: 2 })
  expect(newChallenges('AA')).toBeNull()
  const spent = { left: 0 }, kept = { left: 2 }
  extraInning(spent); extraInning(kept)
  expect([spent.left, kept.left]).toEqual([1, 2])
})

test('성공하면 횟수가 남고 실패하면 줄며, 다 쓰면 청하지 못한다', () => {
  const rng = createRng(1), a = at()
  for (let i = 0; i < 50; i++) expect(challenge(a, 'C', 8, 1, 1, even, rng)?.success ?? true).toBe(true)
  expect(a.batting.left).toBe(2)
  const b = at(1)
  let lost: ChallengeRec | null = null
  for (let i = 0; i < 2000 && !lost; i++) lost = challenge(b, 'C', -0.5, 3, 2, even, rng)
  expect(lost).toMatchObject({ by: 'batter', success: false })
  expect(b.batting.left).toBe(0)
  expect(challenge(b, 'C', 8, 1, 1, even, rng)).toBeNull()
})

test('심판이 대개 맞다는 것을 따진다: 애매하게 보인 공은 청할 만하지 않고, 크게 벗어나 보일수록 확률이 오른다', () => {
  expect(wrongChance(0, 4)).toBeLessThan(0.3)
  expect(wrongChance(2, 4)).toBeLessThan(0.5)
  expect(wrongChance(8, 4)).toBeGreaterThan(wrongChance(4, 4))
  expect(wrongChance(4, 2)).toBeGreaterThan(wrongChance(4, 6))   // 눈이 정확할수록 본 것을 믿는다
})

test('선구가 좋은 타자와 수비가 좋은 포수가 더 자주 맞힌다', () => {
  const rate = (call: 'B' | 'C', v: number) => {
    const rng = createRng(2)
    let n = 0, ok = 0
    for (let i = 0; i < 40000; i++) {
      const r = challenge(at(), call, (rng.next() - 0.5) * 20, 1, 1, { eye: v, catcher: v }, rng)
      if (r && r.by !== 'pitcher') { n++; if (r.success) ok++ }
    }
    return ok / n
  }
  expect(rate('C', 70)).toBeGreaterThan(rate('C', 30))
  expect(rate('B', 70)).toBeGreaterThan(rate('B', 30))
})

test('타석에서 뒤집힌 판정이 볼카운트와 결과에 든다. 챌린지가 없는 타석은 난수를 더 쓰지 않는다', () => {
  const side = makeSide(createRng(1), 't')
  const ctx = { batter: side.lineup[0].player, pitcher: side.startingPitcher, defenseFielding: 50, weather: indoor, clutch: false, timesFaced: 1, guessTarget: null, postseason: false }
  let ended = 0
  for (let seed = 0; seed < 3000; seed++) {
    const log: PitchRec[] = [], res = resolvePaPhysics({ ...ctx, abs: at() }, createRng(seed), log)
    if ('stopped' in res) throw new Error('훅이 없으면 타석은 끝까지 간다')
    const balls = log.filter(p => p.kind === 'B').length
    expect(res.balls).toBe(balls)
    if (res.outcome === 'K') expect(res.strikes).toBe(3)
    const last = log[log.length - 1]
    if (last.abs?.success && (res.outcome === 'K' || res.outcome === 'BB')) ended++
  }
  expect(ended).toBeGreaterThan(0)   // 챌린지로 삼진·볼넷이 되는 타석이 있다
  const a: PitchRec[] = [], b: PitchRec[] = []
  resolvePaPhysics(ctx, createRng(7), a); resolvePaPhysics({ ...ctx, abs: at(0) }, createRng(7), b)
  expect(b).toEqual(a)
})

test('ABS를 쓰지 않는 대회의 경기에는 챌린지가 없다', () => {
  const rng = createRng(4), home = makeSide(rng, 'h'), away = makeSide(rng, 'a')
  const count = (abs?: false) => {
    let n = 0
    for (let seed = 0; seed < 5; seed++) n += simulateGame({ home, away, weather: indoor, postseason: false, pitchLogFor: home.startingPitcher.id, abs }, createRng(seed)).pitchLog!.filter(p => p.abs).length
    return n
  }
  expect(count(false)).toBe(0)
  expect(count()).toBeGreaterThan(0)
})

test('판정 기록은 투구 기록의 챌린지와 맞고, 투구마다 근거값이 남는다', () => {
  const rng = createRng(4), home = makeSide(rng, 'h'), away = makeSide(rng, 'a')
  const pitcher = home.startingPitcher.id
  let seen = 0, tried = 0
  for (let seed = 0; seed < 5; seed++) {
    const g = simulateGame({ home, away, weather: indoor, postseason: false, pitchLogFor: pitcher }, createRng(seed))
    for (const p of g.pitchLog!) { expect(p.x).toBeDefined(); expect(p.d).toBeDefined(); if (p.kind === 'F' && p.late !== undefined) seen++ }
    tried += Object.values(g.calls!).reduce((a, c) => a + c.ch + c.cch, 0)
    const mine = g.pitchLog!.filter(p => p.abs?.by === 'pitcher')
    expect(g.calls![pitcher]?.ch ?? 0).toBeGreaterThanOrEqual(mine.length)
    for (const c of Object.values(g.calls!)) { expect(c.ok).toBeLessThanOrEqual(c.ch); expect(c.cok).toBeLessThanOrEqual(c.cch) }
  }
  expect(seen).toBeGreaterThan(0)
  expect(tried).toBeGreaterThan(0)
})

test('챌린지 문구와 예전 기록의 투구 문구', () => {
  // [구종, 칸, 구속×10, 결과, 카운트, 좌우, 높이, 타이밍, 챌린지, 거리×10]
  expect(challengeText([0, 12, 950, 0, 0, 5, 60, 999, 2, 21])).toBe('타자 챌린지 성공: 스트라이크 → 볼 (존 밖 2.1cm)')
  expect(challengeText([0, 12, 950, 0, 0, 5, 60, 999, 3, 8])).toBe('포수 챌린지 실패: 볼 유지 (존 밖 0.8cm)')
  expect(challengeText([0, 12, 950, 0, 0])).toBeNull()
  expect(pitchText([0, 12, 950, 0, 0])).toContain('13번 · 볼')
  expect(pitchText([0, 12, 950, 2, 0, -12, 78, 9, 0, -30])).toContain('존 안(왼쪽 12cm, 높이 78cm) · 타이밍 9ms 늦음')
})
