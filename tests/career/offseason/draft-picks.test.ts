import { expect, test } from 'vitest'
import { draftSequence, runAmateurDraft } from '../../../src/career/draft'
import { rosterProblems } from '../../../src/career/roster'
import { DRAFT_ROUNDS } from '../../../src/career/rules'
import { newWorld } from '../../support/career'

const repeated = (order: string[]) => Array.from({ length: DRAFT_ROUNDS }, () => order).flat()

test('draftSequence: 증감이 없으면 draftOrder 반복', () => {
  const w = newWorld(1)
  expect(draftSequence(w)).toEqual(repeated(w.draftOrder))
})
test('draftSequence: 사치세 팀은 1라운드만 10순번 하락, 끝을 넘으면 맨 뒤', () => {
  const w = newWorld(1), [first] = w.draftOrder, last = w.draftOrder[29]
  w.cbtPenalty = [first]
  const seq = draftSequence(w)
  expect(seq.indexOf(first)).toBe(10)
  expect(seq.slice(30)).toEqual(repeated(w.draftOrder).slice(30))
  w.cbtPenalty = [w.draftOrder[25]]
  expect(draftSequence(w).slice(0, 30)[29]).toBe(w.cbtPenalty[0])
  w.cbtPenalty = [last]
  expect(draftSequence(w)).toEqual(repeated(w.draftOrder))
})
test('draftSequence: 1라운드 뒤에 ppi, comp 순', () => {
  const w = newWorld(1), [a, b] = w.draftOrder
  w.extraPicks = [{ teamId: a, kind: 'comp' }, { teamId: b, kind: 'ppi' }]
  const seq = draftSequence(w)
  expect([seq[30], seq[31]]).toEqual([b, a])
  expect(seq).toHaveLength(30 * DRAFT_ROUNDS + 2)
})
test('runAmateurDraft: 지명권을 쓰고 비운다', () => {
  const w = newWorld(1), [a, b] = w.draftOrder
  w.extraPicks = [{ teamId: b, kind: 'ppi' }]; w.cbtPenalty = [a]
  const draft = runAmateurDraft(w)
  expect(draft.filter(d => d.teamId === b)).toHaveLength(DRAFT_ROUNDS + 1)
  expect(draft.find(d => d.teamId === a)!.pick).toBe(11)
  expect([w.extraPicks, w.cbtPenalty]).toEqual([[], []])
  expect(rosterProblems(w)).toEqual([])
})
test('runAmateurDraft: 추가 지명권이 ROK 자리보다 많아도 끝난다', () => {
  const w = newWorld(1)
  w.extraPicks = Array.from({ length: 40 }, () => ({ teamId: w.draftOrder[0], kind: 'comp' as const }))
  runAmateurDraft(w)
  expect(rosterProblems(w)).toEqual([])
})
