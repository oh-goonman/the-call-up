import { expect, test } from 'vitest'
import { changeStyle } from '../../src/career/career'
import { ruleDecisions } from '../../src/career/decisions'
import { newWorld, nextWeek } from './fixtures'

test('AI 선수는 5축을 받고 내 선수는 고른 값 그대로', () => {
  const w = newWorld(1)
  const ai = Object.values(w.players).filter(p => p.id !== w.me.playerId)
  const bat = new Set(ai.filter(p => p.position !== 'P').map(p => p.batStyles.s5))
  const pit = new Set(ai.filter(p => p.position === 'P').map(p => p.pitchStyles!.s5))
  expect([...bat].sort()).toEqual(['balanced', 'cannon', 'defender', 'runner'])
  expect([...pit].sort()).toEqual(['arsenal', 'breaking', 'fastball', 'offspeed'])
  expect(w.players[w.me.playerId].batStyles.s5).toBeUndefined()
})
test('5축 변경: 비시즌에 한 번, 타구 분포는 그대로, 다음 시즌에 적응 기간', async () => {
  const w = newWorld(1), me = () => w.players[w.me.playerId]
  w.phase = 'offseason'
  const dist = { ...me().dist }
  expect(changeStyle(w, 's5', 'balanced').reason).toBe('이미 그 스타일입니다') // 빈 값은 밸런스형
  expect(changeStyle(w, 's5', 'fastball').ok).toBe(false)
  expect(changeStyle(w, 's5', 'gamble').reason).toBe('올바른 스타일이 아닙니다') // 예전 스타일은 새로 고를 수 없다
  expect(changeStyle(w, 's5', 'runner')).toEqual({ ok: true })
  expect(me().batStyles.s5).toBe('runner')
  expect(me().dist).toEqual(dist)
  expect(changeStyle(w, 's5', 'cannon').ok).toBe(false)
  for (let i = 0; i < 40 && w.phase === 'offseason'; i++) await nextWeek(w, ruleDecisions)
  expect(w.status[w.me.playerId].adaptDays).toBe(30)
})
