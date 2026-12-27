import { expect, test } from 'vitest'
import { advanceEmptyDay, chooseTraining, finishQuietDay, openDay } from '../../../src/career/agenda'
import { ruleDecisions as D } from '../../../src/career/decisions'
import { newWorld } from '../../support/career'

const world = (off: boolean) => {
  const w = newWorld(1)
  if (off) w.schedule[0] = { ...w.schedule[0], kind: 'off', games: [] }
  return w
}

test('경기 없는 날은 훈련을 정하면 하루가 끝나고 다음 날 버튼을 기다린다', async () => {
  const w = world(true)
  await openDay(w, D)
  expect(await finishQuietDay(w, D)).toBeNull() // 아직 고를 것이 남았다
  await chooseTraining(w, { kind: 'rest' })
  expect(await finishQuietDay(w, D)).not.toBeNull()
  expect([w.dayIndex, w.agenda?.stage]).toEqual([1, 'evening'])
})

test('누를 항목이 없는 날은 다음 날 한 번으로 넘어간다', async () => {
  const w = world(true)
  await openDay(w, D)
  w.agenda!.items = []
  await advanceEmptyDay(w, D)
  expect([w.dayIndex, w.agenda]).toEqual([1, undefined])
})

test('경기가 있는 날은 버튼으로 진행한다', async () => {
  const w = world(false)
  const a = await openDay(w, D)
  expect(a.items.some(i => i.kind === 'game')).toBe(true)
  for (const i of a.items) if (i.kind !== 'game') i.done = true
  expect(await finishQuietDay(w, D)).toBeNull()
  expect(w.dayIndex).toBe(0)
})
