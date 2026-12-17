import { expect, it } from 'vitest'
import { currentItem, openDay, refreshLineup } from '../../src/career/agenda'
import { dayBrief, stepDay } from '../../src/career/career'
import { ruleDecisions as D } from '../../src/career/decisions'
import { absDay } from '../../src/career/form'
import { addUsage } from '../../src/career/lineup'
import { newWorld, strongMe } from './fixtures'

it('아침에 짠 라인업은 경기 전에 쉬기로 하면 다시 짜서 반영한다', async () => {
  const w = strongMe(newWorld(1))
  for (let i = 0; i < 150; i++) { const b = dayBrief(w); if (b.game && !b.game.weather?.rain && !b.injury) break; await stepDay(w, { kind: 'rest' }, D, { fast: true }) }
  const me = w.me.playerId
  addUsage(w, { start: absDay(w) }) // 오늘 선발이 확실한 상태로 시작
  await openDay(w, D)
  const inLineup = () => w.agenda!.side!.lineup.some(s => s.id === me)
  expect(w.agenda!.side).not.toBeNull()
  expect(inLineup()).toBe(true)
  const day = w.dayIndex
  addUsage(w, { sit: [absDay(w)] }) // 요청이 받아들여져 오늘을 쉬기로 함
  expect(inLineup()).toBe(true) // 다시 짜기 전에는 아침 라인업 그대로
  await refreshLineup(w, D)
  expect(inLineup()).toBe(false)
  expect(w.dayIndex).toBe(day)
  expect(currentItem(w)).toBeDefined()
})

it('경기를 치른 저녁에는 다시 짜지 않는다', async () => {
  const w = strongMe(newWorld(1))
  await openDay(w, D)
  const before = JSON.stringify(w.agenda)
  w.agenda!.stage = 'evening'
  await refreshLineup(w, D)
  expect(JSON.stringify(w.agenda)).toBe(before.replace('"morning"', '"evening"'))
})
