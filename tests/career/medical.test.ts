import { playDay } from '../../src/career/day'
import { absDay, roll } from '../../src/career/form'
import { fastAgenda } from '../../src/career/agenda'
import { stepDay } from '../../src/career/career'
import { answerChat, queueChat, TOPICS } from '../../src/career/chat'
import { ruleDecisions } from '../../src/career/decisions'
import { addRisk, injuryRisk, onInjury, onRecovery, rehabTalk } from '../../src/career/medical'
import { openTalks } from '../../src/career/talks'
import type { World } from '../../src/career/world'
import { fromJson, toJson } from '../../src/save'
import { rollInjury } from '../../src/career/status'
import { addBoost, applyAction, pruneEffects } from '../../src/career/training'
import { createRng } from '../../src/sim/rng'
import { newWorld } from './fixtures'

test('injuryRisk는 유효한 배수를 곱한다', () => {
  const w = newWorld(1)
  expect(injuryRisk(w)).toBe(1)
  addRisk(w, 1.5, 3); addRisk(w, 0.7, 21)
  expect(injuryRisk(w)).toBeCloseTo(1.05)
  expect(injuryRisk(w, w.dayIndex + 4)).toBeCloseTo(0.7)
  w.dayIndex += 4
  expect(injuryRisk(w)).toBeCloseTo(0.7)
})
test('rollInjury는 risk만큼 확률을 올리고 rng 소비는 같다', () => {
  const o = { pitcher: true, pitches: 100, fatigue: 100 }
  const count = (risk?: number) => { const r = createRng(3); let c = 0; for (let i = 0; i < 2000; i++) if (rollInjury(r, { ...o, risk })) c++; return c }
  expect(count(2)).toBeGreaterThan(count())
  const a = createRng(4), b = createRng(4)
  expect(rollInjury(a, o)).toBeNull(); expect(rollInjury(b, { ...o, risk: 2 })).toBeNull()
  expect(a.getState()).toBe(b.getState())
})
test('배수는 내 선수에게만', () => {
  const w = newWorld(1), me = w.me.playerId
  addRisk(w, 1000, 30)
  let before: Record<string, number> = {}, played = false
  for (let i = 0; i < 20 && !played; i++) {
    before = Object.fromEntries(Object.entries(w.stats).map(([id, s]) => [id, s.g]))
    played = !!playDay(w).myGame?.played
  }
  expect(played).toBe(true)
  expect(w.status[me].injury).not.toBeNull()
  const others = Object.keys(w.stats).filter(id => id !== me && w.stats[id].g > (before[id] ?? 0))
  expect(others.length).toBeGreaterThan(100)
  expect(others.filter(id => w.status[id].injury).length).toBeLessThan(others.length / 2)
})
test('1보다 작은 훈련 효과는 코치 보너스와 곱해진다', () => {
  for (const [bonus, exp] of [[null, 2.4], ['contact', 3.6]] as const) {
    const w = newWorld(1)
    w.me.coachBonus = bonus
    addBoost(w, { rating: 'all', mult: 0.6, until: absDay(w) })
    applyAction(w, { kind: 'batting' })
    expect(w.status[w.me.playerId].exp.contact).toBeCloseTo(exp)
  }
})
test('pruneEffects는 지난 위험을 지운다', () => {
  const w = newWorld(1)
  addRisk(w, 1.5, 3); addRisk(w, 0.7, 21)
  w.dayIndex += 4
  pruneEffects(w)
  expect(w.me.health!.risk).toEqual([{ mult: 0.7, until: absDay(w, 21) }])
  w.dayIndex += 30
  pruneEffects(w)
  expect(w.me.health!.risk).toBeUndefined()
})

/** 부상 상태를 직접 만든다 */
const hurt = (w: World, daysLeft: number, o: { total?: number; min?: number; max?: number } = {}) => {
  w.status[w.me.playerId].injury = { name: '염좌', daysLeft, spec: { name: '염좌', severity: 'major', minDays: o.min ?? 11, maxDays: o.max ?? 120 } }
  w.me.health = { ...w.me.health, injury: { total: o.total ?? daysLeft } }
}
const st = (w: World) => w.status[w.me.playerId]
/** 대화를 붙여 대답한다 */
const answer = (w: World, topic: 'medical.injury' | 'medical.rehab', id: string) => {
  const chat = queueChat(w, topic, '사실')
  answerChat(w, chat.id, id)
}
const D = { ...ruleDecisions, medical: async () => ({ recoveryDays: 999, line: '진단입니다' }) }

/** 부상이 날 때까지 진행한다 */
async function injured(w: World) {
  addRisk(w, 1000, 30)
  for (let i = 0; i < 20; i++) {
    const { events } = await stepDay(w, { kind: 'rest' }, D)
    const e = events.find(e => e.kind === 'injury' && e.chat)
    if (e) return e
  }
  throw new Error('부상이 나지 않았습니다')
}

test('부상이 나면 메디컬 대화가 붙은 injury 이벤트', async () => {
  const w = newWorld(1), e = await injured(w)
  expect(e).toMatchObject({ kind: 'injury', from: 'medical', text: '진단입니다' })
  const chat = w.me.chats!.find(c => c.id === e.chat)!, inj = st(w).injury!
  expect(chat).toMatchObject({ topic: 'medical.injury', role: 'medical', title: '부상', line: '진단입니다', facts: `${inj.name}: 약 ${inj.daysLeft}일` })
  expect(w.me.health!.injury).toEqual({ total: inj.daysLeft })
})
test('빨리 복귀는 남은 일수를 줄이되 minDays 아래로는 안 간다', () => {
  for (const [left, min, want] of [[40, 11, 30], [12, 11, 11], [8, 11, 8]]) {
    const w = newWorld(1)
    hurt(w, left, { min })
    answer(w, 'medical.injury', 'rush')
    expect(st(w).injury!.daysLeft).toBe(want)
    expect(w.me.health!.injury!.rushed).toBe(true)
  }
})
test('회복 처리: rushed 위험과 긴 부상의 적응 기간', () => {
  for (const [total, slow, days] of [[30, false, 10], [30, true, 3], [29, false, 0]] as const) {
    const w = newWorld(1)
    w.me.health = { injury: { total, rushed: true, ...(slow && { slow: true as const }) } }
    onRecovery(w); onRecovery(w)
    expect(st(w).adaptDays).toBe(days)
    expect(w.me.health.risk).toEqual([{ mult: 1.6, until: absDay(w) + 30 }])
    expect(w.me.health.injury).toBeUndefined()
  }
  const old = newWorld(1)
  onRecovery(old)
  expect(old.me.health).toBeUndefined()
})
test('stepDay에서 회복하면 복귀 처리를 한다', async () => {
  const w = newWorld(1)
  hurt(w, 1, { total: 40 })
  w.me.health!.injury!.rushed = true
  await stepDay(w, { kind: 'rest' }, ruleDecisions)
  expect(st(w).injury).toBeNull()
  expect(st(w).adaptDays).toBe(10)
  expect(injuryRisk(w)).toBeCloseTo(1.6)
})
test('새 부상은 health.injury를 다시 만든다', () => {
  const w = newWorld(1)
  hurt(w, 20)
  w.me.health!.injury = { total: 50, rehab: true, slow: true, rushed: true }
  onInjury(w)
  expect(w.me.health!.injury).toEqual({ total: 20 })
})
test('부상이 끝난 뒤의 대답은 무시', () => {
  for (const [topic, id] of [['medical.injury', 'rush'], ['medical.rehab', 'hard']] as const) {
    const w = newWorld(1)
    w.me.health = { injury: { total: 40 } }
    const before = JSON.stringify([st(w), w.me.health])
    answer(w, topic, id)
    expect(JSON.stringify([st(w), w.me.health])).toBe(before)
    expect(w.me.chats).toEqual([])
  }
})
test('재활은 절반이 지나면 한 번', () => {
  const w = newWorld(1)
  hurt(w, 21, { total: 40 })
  expect(rehabTalk(w)).toBeNull()
  st(w).injury!.daysLeft = 20
  const p = rehabTalk(w)!
  expect(p.topic).toBe('medical.rehab')
  const [e] = openTalks(w, [p], { fast: true, day: w.dayIndex })
  expect(e).toMatchObject({ kind: 'injury', from: 'medical' })
  answerChat(w, e.chat!, 'slow')
  expect(w.me.health!.injury).toEqual({ total: 40, rehab: true, slow: true })
  expect(rehabTalk(w)).toBeNull()
  hurt(w, 10, { total: 29 })
  expect(rehabTalk(w)).toBeNull()
})
test('stepDay가 재활 대화를 연다', async () => {
  const w = newWorld(1)
  hurt(w, 21, { total: 40 })
  const { events } = await stepDay(w, { kind: 'rest' }, ruleDecisions)
  expect(events).toContainEqual(expect.objectContaining({ kind: 'injury', from: 'medical', chat: expect.stringContaining('medical.rehab') }))
})
test('강하게: 25%는 길어지고 나머지는 짧아진다', () => {
  const w = newWorld(1)
  const dayWhere = (bad: boolean) => Array.from({ length: 200 }, (_, d) => d).find(d => (roll(w, 'rehab.hard', d) < 0.25) === bad)!
  for (const [bad, left, max, want] of [[true, 20, 120, 30], [true, 20, 25, 25], [false, 20, 120, 16], [false, 1, 120, 1]] as const) {
    w.dayIndex = dayWhere(bad)
    hurt(w, left, { total: 40, max })
    answer(w, 'medical.rehab', 'hard')
    expect([bad, left, st(w).injury!.daysLeft]).toEqual([bad, left, want])
    expect(w.me.health!.injury!.rehab).toBe(true)
  }
})
test('빠르게 넘기기는 부상에서 멈추고 대답이 일정에 남는다. 저장해도 남는다', async () => {
  const w = newWorld(1)
  addRisk(w, 1000, 100)
  let stoppedFor = ''
  for (let i = 0; i < 20 && stoppedFor !== 'injury'; i++) {
    delete w.agenda
    ;({ stoppedFor } = await fastAgenda(w, 'seasonEnd', D))
  }
  expect(stoppedFor).toBe('injury')
  expect(w.agenda!.items).toContainEqual(expect.objectContaining({ kind: 'chat', from: 'medical' }))
  const r = fromJson(toJson(w))
  if (!r.ok) throw new Error(r.reason)
  expect(r.world.me.health).toEqual(w.me.health)
  const chat = r.world.me.chats!.find(c => c.topic === 'medical.injury')!
  expect(TOPICS[chat.topic].options(r.world, chat).map(o => o.label)).toEqual(['완전히 낫고 돌아오겠습니다', '빨리 복귀하겠습니다'])
})
