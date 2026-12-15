import { expect, test, vi } from 'vitest'
import { answerChat, TOPICS } from '../../src/career/chat'
import { midReview, queueMeeting, reviewReason } from '../../src/career/debut'
import { absDay } from '../../src/career/form'
import { stepDay } from '../../src/career/career'
import { ruleDecisions, type Decisions } from '../../src/career/decisions'
import { LEVEL_MEAN } from '../../src/career/generate'
import type { Plan, Role } from '../../src/career/role'
import { npcOf } from '../../src/npc/state'
import { clubKey, emptyStat } from '../../src/career/world'
import { newWorld } from './fixtures'

// 성적 점수는 world.prev에 적은 값을 그대로 쓴다(표본 크기는 world.stats가 정한다)
vi.mock('../../src/career/perf', async orig => ({
  ...await orig<typeof import('../../src/career/perf')>(),
  levelPerfBonus: (w: { prev?: Record<string, number> }, id: string) => w.prev?.[id] ?? 0,
}))

type W = ReturnType<typeof newWorld>
const abilities = (w: W, id: string, v: number) => {
  const p = w.players[id]
  for (const r of [p.bat, p.pitch]) if (r) for (const k of Object.keys(r)) (r as unknown as Record<string, number>)[k] = v
}
/** 나이와 능력치(레벨 평균 + diff)를 맞추고, 40일 전 면담에서 받은 방침을 준다. form은 성적 점수 */
function setup(age: number, diff: number, role: Role, plan: Plan, form = 0): W {
  const w = newWorld(1), id = w.me.playerId
  w.players[id].age = age; abilities(w, id, LEVEL_MEAN[w.me.level] + diff)
  for (const other of rivals(w)) abilities(w, other, LEVEL_MEAN[w.me.level] - 5)
  w.me.metTeam = w.me.teamId
  w.dayIndex = 40
  w.me.role = { role, plan, teamId: w.me.teamId, level: w.me.level, year: w.year, day: 0, trend: 0, standing: rivalBetter(w) }
  w.prev = { [id]: form }
  w.stats[id] = emptyStat(); w.stats[id].bat.pa = 200
  return w
}
const rivals = (w: W) => w.clubs[clubKey(w.me.teamId, w.me.level)].filter(id => id !== w.me.playerId && w.players[id].position === w.players[w.me.playerId].position)
const rivalBetter = (w: W) => Number(rivals(w).some(id => Object.values(w.players[id].bat)[0] > Object.values(w.players[w.me.playerId].bat)[0]))
const later = async (w: W, days: number, d: Decisions = ruleDecisions) => { await midReview(w, d, false); w.dayIndex += days; await midReview(w, d, false) }

test('좋은 흐름이 30일 이어져야 다시 평가한다', async () => {
  const w = setup(21, -3, 'prospect', 'develop', 3)
  await later(w, 29)
  expect(w.me.due).toBeUndefined()
  w.dayIndex += 1
  await midReview(w, ruleDecisions, false)
  expect(w.me.due).toMatchObject({ role: 'ready', plan: 'play', why: 'hot' })
  expect(reviewReason(w)).toBe('review')
})

test('면담한 지 30일이 안 됐거나 시즌에 두 번 바뀌었으면 바꾸지 않는다', async () => {
  const held = setup(21, -3, 'prospect', 'develop', 3)
  held.me.role!.day = absDay(held)
  await midReview(held, ruleDecisions, true)
  expect(held.me.due).toBeUndefined()
  const full = setup(21, -3, 'prospect', 'develop', 3)
  full.me.role!.mid = 2
  await midReview(full, ruleDecisions, true)
  expect(full.me.due).toBeUndefined()
})

test('올스타 휴식기에는 바로 평가하고, 감독(AI)이 유지하자면 그대로 둔다', async () => {
  const w = setup(21, -3, 'prospect', 'develop', 3)
  await midReview(w, { ...ruleDecisions, review: async () => ({ change: false, line: '' }) }, true)
  expect(w.me.due).toBeUndefined()
  w.me.role!.trend = 0
  await midReview(w, ruleDecisions, true)
  expect(w.me.due).toMatchObject({ why: 'half' })
})

test('시즌 중에는 진로 재설계를 꺼내지 않는다', async () => {
  const w = setup(27, -8, 'specialist', 'play', -3)
  await later(w, 30)
  expect(w.me.due).toMatchObject({ role: 'specialist', plan: 'rebuild', why: 'cold' })
})

test('나보다 나은 경쟁자가 빠진 상태가 2주 이어지면 기회를 준다', async () => {
  const w = setup(21, -8, 'prospect', 'develop')
  for (const id of rivals(w)) abilities(w, id, 80)
  w.me.role!.standing = 1
  for (const id of rivals(w)) w.status[id].il = { sinceDay: 0, minDays: 60, long: true }
  await later(w, 14)
  expect(w.me.due).toMatchObject({ plan: 'play', why: 'open' })
})

test('재평가 면담은 감독이 정한 말로 시작하고, 계획이 같으면 효과를 겹쳐 걸지 않는다', () => {
  const w = setup(21, -3, 'prospect', 'develop', 3)
  w.me.due = { role: 'ready', plan: 'develop', why: 'hot', line: '생각이 바뀌었습니다.' }
  const [chat] = queueMeeting(w, 'review')
  expect(chat.line).toBe('생각이 바뀌었습니다.')
  expect(w.me.role).toMatchObject({ role: 'ready', plan: 'develop', mid: 1 })
  expect(w.me.due).toBeUndefined()
  answerChat(w, chat.id, 'follow')
  expect(w.me.boosts ?? []).toEqual([])
})

test('진로 재설계는 거절할 수 있고, 거절하면 신뢰와 출전이 준다', () => {
  const w = setup(27, -8, 'specialist', 'play')
  const [chat] = queueMeeting(w, 'season')
  expect(chat.ctx.plan).toBe('convert')
  expect(TOPICS['meet.team'].options(w, chat).map(o => o.label)).toEqual(['해 보겠습니다', '지금 자리를 지키겠습니다'])
  const trust = npcOf(w, 'manager').trust
  answerChat(w, chat.id, 'stay')
  expect(w.me.role!.plan).toBe('play')
  expect(npcOf(w, 'manager').trust).toBeLessThan(trust)
  expect(w.me.usage!.sit!.length).toBeGreaterThan(0)
  expect(w.me.goal).toBe('SS') // 목표는 지금 자리의 전문 그대로
})

test('하루를 진행하면 올스타 휴식기에 재평가가 잡힌다', async () => {
  const w = setup(21, -3, 'prospect', 'develop', 3)
  w.dayIndex = w.schedule.findIndex(d => d.kind === 'allstar')
  await stepDay(w, { kind: 'rest' }, ruleDecisions)
  expect(w.me.due).toMatchObject({ why: 'half' })
})

test('이미 하고 있는 진로 재설계는 다시 묻지 않는다', () => {
  const w = setup(27, -8, 'ready', 'convert')
  w.me.due = { role: 'specialist', plan: 'convert', why: 'half', line: '' }
  const [chat] = queueMeeting(w, 'review')
  expect(TOPICS['meet.team'].options(w, chat).map(o => o.label)).toEqual(['확인'])
})

test('표본이 작으면 전반기 결산이 와도 바꾸지 않는다', async () => {
  const w = setup(19, 10, 'prospect', 'develop') // 능력치는 레벨 평균보다 훨씬 위
  w.stats[w.me.playerId].bat.pa = 16
  await midReview(w, ruleDecisions, true)
  expect(w.me.due).toBeUndefined()
})

test('성적이 받쳐 주지 않으면 능력치만으로 방침을 올리지 않는다', async () => {
  for (const form of [-1.5, 0]) {
    const w = setup(19, 10, 'prospect', 'develop', form)
    await midReview(w, ruleDecisions, true)
    expect(w.me.due).toBeUndefined()
  }
})

test('경쟁자가 빠진 기회는 표본이 없어도 오지만, 방침은 그대로 두고 계획만 바꾼다', async () => {
  const w = setup(19, 10, 'prospect', 'develop')
  w.stats[w.me.playerId].bat.pa = 0
  w.me.role!.standing = 1 // 지난 면담 때는 더 나은 경쟁자가 있었다
  await later(w, 14)
  expect(w.me.due).toMatchObject({ role: 'prospect', plan: 'play', why: 'open' })
})
