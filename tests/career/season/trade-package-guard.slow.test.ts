import { expect, test } from 'vitest'
import { stepDay } from '../../../src/career/career'
import { ruleDecisions } from '../../../src/career/decisions'
import { rosterProblems } from '../../../src/career/roster'
import { newWorld } from '../../support/career'

/** 받는 팀의 그 레벨에 내보낼 같은 포지션 선수가 없을 때 유망주 패키지 트레이드가 "받을 자리가 없습니다"로 멈추던 문제 */
test('27세 선수로 한 시즌을 훈련하며 보내도 트레이드가 멈추지 않는다', async () => {
  const w = newWorld(1, { age: 27 })
  for (let day = 1; w.phase !== 'offseason' && day < 700; day++) {
    const st = w.status[w.me.playerId]
    const action = st.injury || st.fatigue >= 70 ? { kind: 'rest' as const } : w.schedule[w.dayIndex]?.kind === 'game' ? w.me.routine.gameDay : w.me.routine.offDay
    await stepDay(w, action, ruleDecisions, { fast: true })
    if (day % 30 === 0) expect(rosterProblems(w)).toEqual([])
  }
  expect(w.phase).toBe('offseason')
}, 600_000)
