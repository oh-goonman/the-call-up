import { expect, test, vi } from 'vitest'
import { stepDay, todaysGame } from '../../src/career/career'
import { ruleDecisions, type Decisions } from '../../src/career/decisions'
import { roll } from '../../src/career/form'
import { newWorld, playedLog, strongMe } from './fixtures'

// 판정은 늘 걸리게 두고 stepDay가 옮긴 날의 것을 버리는지만 본다
vi.mock('../../src/career/talks', async load => ({
  ...await load<typeof import('../../src/career/talks')>(),
  managerTalks: () => [{ topic: 'form.longCold', facts: '사실', sev: 1 }],
  coachTalks: () => [],
  mediaTalks: () => [],
}))

/** 14일째 밤(프런트 결정)에 경기가 있는 날 */
async function frontDay(move: 'hold' | 'promote') {
  const w = strongMe(newWorld(1))
  w.dayIndex = 13
  while (!todaysGame(w) || roll(w, 'form.longCold', w.dayIndex) >= 0.9) w.dayIndex += 14
  playedLog(w, 90)
  const level = w.me.level
  const decisions: Decisions = { ...ruleDecisions, front: async () => ({ move, line: '' }) }
  const { events } = await stepDay(w, { kind: 'rest' }, decisions)
  return { moved: w.me.level !== level, talked: events.some(e => e.kind === 'chat'), pending: w.me.chats?.map(c => c.topic) ?? [] }
}

test('그날 레벨이 바뀌면 대화를 버린다', async () => {
  expect(await frontDay('hold')).toEqual({ moved: false, talked: true, pending: ['form.longCold'] })
  expect(await frontDay('promote')).toEqual({ moved: true, talked: false, pending: ['front.notice'] })
})
