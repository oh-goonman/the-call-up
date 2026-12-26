import { restEase } from '../../src/career/career'
import { TOPICS, type Chat } from '../../src/career/chat'
import type { DayReport } from '../../src/career/day'
import { PRESS, tickPressure } from '../../src/career/pressure'
import { FORM } from '../../src/career/rules'
import { tickForm } from '../../src/career/streak'
import { applyAction } from '../../src/career/training'
import { myStatus } from '../../src/career/world'
import { npcOf } from '../../src/npc/state'
import { newWorld } from './fixtures'

const report = (w: ReturnType<typeof newWorld>, played: boolean | null): DayReport => ({ dayIndex: w.dayIndex, games: 1, postponed: 0, myInjury: null, myRecovered: false,
  myGame: played === null ? null : { played } as DayReport['myGame'] })

test('휴식 훈련은 그날 경기에 빠졌을 때(경기 없는 날 포함)만 부진을 풀어 준다', () => {
  for (const [played, eased] of [[true, false], [false, true], [null, true]] as const) {
    const w = newWorld(1); w.phase = 'season'; w.dayIndex = 10
    const st = myStatus(w); st.form = -4
    applyAction(w, { kind: 'rest' })
    restEase(w, report(w, played))
    expect(st.form).toBeCloseTo(eased ? -4 * FORM.rest : -4, 6)
    expect(st.restDay).toBeUndefined()
  }
  // 휴식을 고르지 않았으면 빠져도 그대로다
  const w = newWorld(1); w.phase = 'season'; w.dayIndex = 10; myStatus(w).form = -4
  restEase(w, report(w, false)); expect(myStatus(w).form).toBe(-4)
})

/** 까닭 없는 감(운)이 끼지 않도록, 같은 날을 효과 있는 쪽과 없는 쪽으로 견준다 */
function week(withTalk: boolean, trust = 50): number {
  const w = newWorld(1); w.phase = 'season'; w.dayIndex = 30; npcOf(w, 'coach').trust = trust
  myStatus(w).form = -4
  if (withTalk) TOPICS['slump.confidence'].apply(w, {} as Chat, 'talk')
  for (let i = 0; i < 7; i++) { tickForm(w); w.dayIndex++ }
  return myStatus(w).form ?? 0
}

test('부진 진단 면담은 바로 오르지 않고 7일에 걸쳐 부진을 더 빨리 식히며, 코치 신뢰가 높을수록 크다', () => {
  const w = newWorld(1); w.phase = 'season'; w.dayIndex = 30; myStatus(w).form = -4
  TOPICS['slump.confidence'].apply(w, {} as Chat, 'talk')
  expect(myStatus(w).form).toBe(-4) // 바로는 그대로
  const none = week(false), mid = week(true, 50), high = week(true, 100)
  expect(mid).toBeGreaterThan(none); expect(high).toBeGreaterThan(mid)
  // 효과가 끝나면 지운다
  for (let i = 0; i < 8; i++) { tickForm(w); w.dayIndex++ }
  expect(myStatus(w).mend).toBeUndefined()
})

test('부담감은 빨리 쌓이고 천천히 풀리며, 부담을 덜어 주면 7일 동안 목표가 낮아지고 빨리 내려간다', () => {
  // 마이너의 내 선수: 목표는 부진만 본다(−자신감×slump)
  const rising = newWorld(1); rising.phase = 'season'; rising.dayIndex = 30
  myStatus(rising).form = -4 // 목표 +1
  tickPressure(rising)
  expect(myStatus(rising).press).toBeCloseTo(1 * PRESS.rate, 6)
  const falling = () => { const w = newWorld(1); w.phase = 'season'; w.dayIndex = 30; myStatus(w).press = 4; return w } // 목표 0
  const slow = falling(); tickPressure(slow)
  expect(myStatus(slow).press).toBeCloseTo(4 - 4 * PRESS.rateDown, 6)
  const eased = falling(); npcOf(eased, 'manager').trust = 50
  TOPICS['slump.pressure'].apply(eased, {} as Chat, 'own')
  expect(myStatus(eased).press).toBe(4) // 바로는 그대로
  tickPressure(eased)
  expect(myStatus(eased).press!).toBeLessThan(myStatus(slow).press!)
})
