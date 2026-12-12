import { itemsFromEvents } from '../../src/career/agenda'
import { advanceWeek, stepDay } from '../../src/career/career'
import { answerChat } from '../../src/career/chat'
import { ruleDecisions } from '../../src/career/decisions'
import { moveMe } from '../../src/career/offseason'
import { OPTION_YEARS } from '../../src/career/rules'
import { clubKey, type World } from '../../src/career/world'
import { npcOf } from '../../src/npc/state'
import { newWorld } from './fixtures'

const says = (move: 'promote' | 'demote') => ({ ...ruleDecisions, front: async () => ({ move, line: '테스트 대사' }) })
/** 다음 stepDay가 프런트 점검일(dayIndex % 14 === 0)이 되게 한다 */
const checkDay = async (w: World, move: 'promote' | 'demote') => { w.dayIndex = 13; return (await stepDay(w, { kind: 'rest' }, says(move))).events }

const cases = [
  ['promotion', 'promote', (_: World) => {}],
  ['demotion', 'demote', (w: World) => moveMe(w, 'MLB')],
  ['dfa', 'demote', (w: World) => { moveMe(w, 'MLB'); w.status[w.me.playerId].optionsUsed = OPTION_YEARS }],
] as const

test('승격·강등·DFA는 통보 대화가 붙는다', async () => {
  for (const [kind, move, setup] of cases) {
    const w = newWorld(1)
    setup(w)
    const events = await checkDay(w, move)
    const chat = w.me.chats!.find(c => c.topic === 'front.notice')!
    expect(events).toContainEqual(expect.objectContaining({ kind, from: 'front', chat: chat.id }))
    expect(chat).toMatchObject({ role: 'front', title: '통보', line: '테스트 대사', club: clubKey(w.me.teamId, w.me.level) })
    expect(chat.facts).not.toContain('테스트 대사')
    expect(chat.facts).toBe(events.find(e => e.chat === chat.id)!.text.replace('테스트 대사', '').trim())
  }
})

test('각오를 다지면 프런트 신뢰 +2, 납득하지 못하면 -3', async () => {
  for (const [option, delta] of [['ready', 2], ['complain', -3]] as const) {
    const w = newWorld(1)
    await checkDay(w, 'promote')
    const before = npcOf(w, 'front').trust
    answerChat(w, w.me.chats!.find(c => c.topic === 'front.notice')!.id, option)
    expect(npcOf(w, 'front').trust).toBe(before + delta)
  }
})

test('동의 요청은 대화 없이 그대로', async () => {
  const w = newWorld(1)
  moveMe(w, 'MLB')
  w.status[w.me.playerId].mlbDays = 860
  const events = await checkDay(w, 'demote')
  const consent = events.find(e => e.kind === 'consent')!
  expect(consent.from).toBe('front')
  expect(consent.chat).toBeUndefined()
  expect(w.me.chats?.some(c => c.topic === 'front.notice') ?? false).toBe(false)
})

test('비시즌 advanceWeek는 통보 대화를 만들지 않는다', async () => {
  const w = newWorld(1)
  w.phase = 'offseason'
  w.offseasonWeek = 2
  const events = await advanceWeek(w, says('promote'))
  expect(events.some(e => e.kind === 'promotion')).toBe(true)
  expect(w.me.chats ?? []).toEqual([])
})

test('일정에서는 프런트: 통보 항목', async () => {
  const w = newWorld(1)
  const items = itemsFromEvents(w, await checkDay(w, 'promote'))
  expect(items).toContainEqual(expect.objectContaining({ kind: 'chat', from: 'front', title: '통보' }))
})
