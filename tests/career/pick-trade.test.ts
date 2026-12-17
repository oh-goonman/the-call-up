import { expect, test } from 'vitest'
import { draftSequence, nextDraftYear, pickKey, runAmateurDraft } from '../../src/career/draft'
import { runTrades, tradablePicks } from '../../src/career/trade'
import { TEAMS } from '../../src/data/teams'
import { newWorld } from './fixtures'

const offseason = (seed = 1) => { const w = newWorld(seed); w.phase = 'offseason'; w.offseasonWeek = 4; return w }

test('트레이드된 지명권은 가진 팀 이름으로 지명 순서에 들어간다', () => {
  const w = offseason(), [a, b] = [w.draftOrder[0], w.draftOrder[5]]
  w.year = nextDraftYear(w); w.phase = 'season'
  const base = draftSequence(w)
  w.pickOwners = { [pickKey(w.year, 1, a)]: b, [pickKey(w.year, 3, b)]: a }
  const seq = draftSequence(w)
  expect(seq.filter((t, i) => t !== base[i])).toHaveLength(2)
  expect(seq.length).toBe(base.length)
  expect(seq[0]).toBe(b) // 가장 앞 1라운드 지명권이 b에게
  expect(tradablePicks(w, a).some(p => p.year === w.year && p.round === 1 && p.orig === a)).toBe(false)
})

test('AI 트레이드가 지명권을 얹으면 소유가 바뀌고, 드래프트가 끝나면 지워진다', async () => {
  let w = offseason(1), moved = 0
  for (const seed of [1, 2, 3]) {
    w = offseason(seed)
    for (const id of Object.keys(w.standings)) { const s = w.standings[id]; const i = id.charCodeAt(0) + id.charCodeAt(1); s.w = 60 + (i % 40); s.l = 162 - s.w }
    for (let k = 0; k < 4; k++) runTrades(w, 6)
    moved = Object.keys(w.pickOwners ?? {}).length
    if (moved) break
  }
  expect(moved).toBeGreaterThan(0)
  for (const [k, owner] of Object.entries(w.pickOwners!)) {
    const [, round, orig] = k.split(':')
    expect(Number(round)).toBeLessThanOrEqual(5)
    expect(TEAMS.some(t => t.id === owner) && owner !== orig).toBe(true)
  }
  // 각 팀 지명권 수의 합은 변하지 않는다
  const total = TEAMS.reduce((n, t) => n + tradablePicks(w, t.id).length, 0)
  expect(total).toBe(2 * 5 * TEAMS.length)
  w.year = nextDraftYear(w); w.phase = 'season'
  runAmateurDraft(w)
  expect(Object.keys(w.pickOwners ?? {}).filter(k => Number(k.split(':')[0]) <= w.year)).toEqual([])
})
