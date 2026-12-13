import { RATING_KO, ruleDecisions } from '../../src/career/decisions'
import { LEVEL_MEAN } from '../../src/career/generate'
import { overall } from '../../src/career/overall'
import { createRng } from '../../src/sim/rng'
import { generatePlayer } from '../../src/career/generate'
import type { Player } from '../../src/sim/types'

const base = generatePlayer(createRng(1), { level: 'AA', position: '1B' })
const withOverall = (v: number): Player => ({ ...base, bat: { contact: v, power: v, eye: v, speed: v, fielding: v, arm: v } })

test('ruleDecisions: medical은 중간값', async () => {
  const r = await ruleDecisions.medical({ injury: { name: '손가락 타박상', severity: 'minor', minDays: 2, maxDays: 10 }, fatigue: 30 })
  expect(r.recoveryDays).toBe(6); expect(r.line).toBe('손가락 타박상입니다. 약 6일 쉬어야 합니다.')
})
test('coachAdvice는 가장 약한 능력치', async () => {
  const r = await ruleDecisions.coachAdvice({ player: base, weakest: ['eye', 'power'] })
  expect(r.rating).toBe('eye'); expect(r.line).toContain(RATING_KO.eye)
})
test('front: 승격·강등·유지 경계', async () => {
  const ctx = (v: number, level: 'ROK' | 'AA' | 'MLB', perfBonus = 0) => ({ player: withOverall(v), level, perfBonus, age: 25, canTrade: false })
  const up = LEVEL_MEAN.AAA - 2
  expect((await ruleDecisions.front(ctx(up, 'AA'))).move).toBe('promote')
  expect((await ruleDecisions.front(ctx(up - 1, 'AA'))).move).toBe('hold')
  expect((await ruleDecisions.front(ctx(up - 1, 'AA', 1))).move).toBe('promote')
  expect(overall(withOverall(40))).toBeCloseTo(40, 9)
  expect((await ruleDecisions.front(ctx(LEVEL_MEAN.AA - 8 - 1, 'AA'))).move).toBe('demote')
  expect((await ruleDecisions.front(ctx(LEVEL_MEAN.AA - 8, 'AA'))).move).toBe('hold')
  expect((await ruleDecisions.front(ctx(99, 'MLB'))).move).toBe('hold')   // 최고 레벨은 승격 없음
  expect((await ruleDecisions.front(ctx(1, 'ROK'))).move).toBe('hold')    // 최저 레벨은 강등 없음
  for (const m of ['promote', 'demote', 'hold'] as const) expect((await ruleDecisions.front(ctx(m === 'promote' ? 99 : m === 'demote' ? 1 : 43, 'AA'))).line.length).toBeGreaterThan(0)
})
test('positionAdvice는 첫 후보를 권함, media는 부호', async () => {
  expect(await ruleDecisions.positionAdvice({ player: base, candidates: [{ kind: 'change', position: 'LF', reason: 'blocked' }] })).toEqual({ pick: { kind: 'change', position: 'LF', reason: 'blocked' }, line: '감독이 좌익수 포지션 변경을 권합니다' })
  expect((await ruleDecisions.media({ tone: 'great', summary: '3안타', name: '홍길동', day: 0 })).popularityDelta).toBe(3)
  expect((await ruleDecisions.media({ tone: 'bad', summary: '무안타', name: '홍길동', day: 0 })).popularityDelta).toBe(-3)
})
test('기사 문장은 틀에 선수 이름과 그날 성적을 넣고, 날마다 틀이 바뀐다', async () => {
  for (const tone of ['great', 'bad'] as const) {
    const lines = await Promise.all(Array.from({ length: 24 }, (_, i) => i).map(async day => (await ruleDecisions.media({ tone, summary: '4타수 3안타', name: '홍길동', day })).line))
    for (const l of lines) { expect(l).toContain('홍길동'); expect(l).toContain('4타수 3안타'); expect(l).not.toMatch(/[{}]/) }
    expect(new Set(lines).size).toBe(24)
  }
})
