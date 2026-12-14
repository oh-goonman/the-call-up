import { expect, test } from 'vitest'
import { fastAgenda, openDay } from '../../src/career/agenda'
import { ruleDecisions } from '../../src/career/decisions'
import { createTournament } from '../../src/career/intl/tournament'
import { needsOpenDay } from '../../src/ui/format'
import { newWorld } from '../career/fixtures'

test('시즌 중 일정이 없으면 화면이 바로 연다', async () => {
  const w = newWorld(1)
  expect(needsOpenDay(w)).toBe(true)
  await openDay(w, ruleDecisions)
  expect(needsOpenDay(w)).toBe(false)
  w.me.retired = true; delete w.agenda
  expect(needsOpenDay(w)).toBe(false)
})

test('비시즌은 주간 일정을 열고, 대회는 명단 발표 일정부터 연다', async () => {
  const w = newWorld(1)
  w.phase = 'offseason'; w.offseasonWeek = 1
  expect(needsOpenDay(w)).toBe(true)
  createTournament(w, 'premier12')
  expect(needsOpenDay(w)).toBe(true) // 명단 발표
  await openDay(w, ruleDecisions)
  expect(needsOpenDay(w)).toBe(false) // 참가를 정하기 전
  delete w.agenda
  w.intl!.stage = 'play'
  expect(needsOpenDay(w)).toBe(true)
})

test('일정을 자동으로 연 뒤 빠르게 넘겨도 결과는 같다', async () => {
  const direct = newWorld(1), opened = newWorld(1)
  await fastAgenda(direct, 'week', ruleDecisions)
  await openDay(opened, ruleDecisions)
  await fastAgenda(opened, 'week', ruleDecisions)
  expect(JSON.stringify(opened)).toBe(JSON.stringify(direct))
})
