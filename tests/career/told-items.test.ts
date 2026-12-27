import { expect, test } from 'vitest'
import { canNextDay, chooseTraining, currentItem, chatOf, fastAgenda, isWelcome, openDay, resolveItem, runDay, type Agenda } from '../../src/career/agenda'
import { TOPICS } from '../../src/career/chat'
import { dayBrief, stepDay } from '../../src/career/career'
import { ruleDecisions as D } from '../../src/career/decisions'
import { ELIGIBLE_SKILL } from '../../src/sim/types'
import type { World } from '../../src/career/world'
import { newWorld } from './fixtures'

const coachWord = (a: Agenda | undefined) => a?.items.filter(i => i.from === 'coach' && i.text.includes('포지션 가능')) ?? []
/** 3루 숙련도가 수비 훈련 한 번이면 채워지는 선수 */
const nearly = (w: World) => { w.players[w.me.playerId].posSkill!['3B'] = ELIGIBLE_SKILL - 0.1;   // 한 번에 오르는 양은 코치·나이에 따라 달라 바로 아래로 둔다
  w.status[w.me.playerId].practice = ['3B'] }

test('코치의 통보(새 포지션 가능)는 그날 저녁 일정 항목으로 나온다', async () => {
  const w = newWorld(1)
  for (let i = 0; i < 150 && !(dayBrief(w).game && !dayBrief(w).injury); i++) await stepDay(w, { kind: 'rest' }, D, { fast: true })
  nearly(w)
  await openDay(w, D)
  for (let i = currentItem(w); i && i.kind !== 'game'; i = currentItem(w)) {
    if (i.kind === 'training') await chooseTraining(w, { kind: 'fielding', position: '3B' })
    else if (i.kind === 'chat') resolveItem(w, i.id, TOPICS[chatOf(w, i)!.topic].options(w, chatOf(w, i)!)[0].id)
    else resolveItem(w, i.id, 'ok')
    if (isWelcome(i)) await openDay(w, D)
  }
  const events = await runDay(w, D)
  expect(coachWord(w.agenda)).toMatchObject([{ kind: 'notice', title: '코칭', done: false }])
  expect(events.some(e => e.text.includes('포지션 가능'))).toBe(false) // 알림 상자에 또 뜨지 않는다
  expect(canNextDay(w)).toBe(false)
})

test('빠르게 넘기는 동안 온 통보도 일정 항목으로 남는다', async () => {
  const w = newWorld(1)
  for (let i = 0; i < 150 && !(dayBrief(w).game && !dayBrief(w).injury); i++) await stepDay(w, { kind: 'rest' }, D, { fast: true })
  for (const item of (await openDay(w, D)).items) if (isWelcome(item)) item.done = true
  delete w.me.debut
  nearly(w)
  w.me.routine = { gameDay: { kind: 'fielding', position: '3B' }, offDay: { kind: 'fielding', position: '3B' } }
  await fastAgenda(w, 'week', D)
  expect(coachWord(w.agenda)).toHaveLength(1)
})

test('훈련을 고른 뒤 빠르게 넘겨도 그 훈련에서 나온 통보가 남는다', async () => {
  const w = newWorld(1)
  for (let i = 0; i < 150 && !(dayBrief(w).game && !dayBrief(w).injury); i++) await stepDay(w, { kind: 'rest' }, D, { fast: true })
  for (const item of (await openDay(w, D)).items) if (isWelcome(item)) item.done = true
  delete w.me.debut
  delete w.agenda
  nearly(w)
  await openDay(w, D)
  while (currentItem(w)!.kind !== 'training') resolveItem(w, currentItem(w)!.id, 'ok')
  await chooseTraining(w, { kind: 'fielding', position: '3B' })
  await fastAgenda(w, 'week', D)
  expect(coachWord(w.agenda)).toHaveLength(1)
})
