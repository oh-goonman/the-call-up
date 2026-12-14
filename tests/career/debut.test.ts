import { canPlay, currentItem, fastAgenda, openDay, resolveItem } from '../../src/career/agenda'
import { answerChat, chatLine, TOPICS } from '../../src/career/chat'
import { queueMeeting } from '../../src/career/debut'
import { ruleDecisions } from '../../src/career/decisions'
import { absDay } from '../../src/career/form'
import { swapPlayers } from '../../src/career/roster'
import { rosterRows } from '../../src/ui/format'
import { npcOf } from '../../src/npc/state'
import { newWorld, pitcherInput } from './fixtures'

type W = ReturnType<typeof newWorld>
const topics = (w: W) => w.agenda!.items.map(i => i.ref === 'debut' ? 'debut' : i.ref?.split(':')[1] ?? i.kind)
const debutant = (input?: Parameters<typeof newWorld>[1]) => { const w = newWorld(1, input); w.me.debut = true; return w }
/** 아침 항목을 첫 선택지로 모두 답한다 */
async function finish(w: W): Promise<void> {
  for (let item = currentItem(w); item && !w.agenda!.planned; item = currentItem(w)) {
    const chat = w.me.chats?.find(c => c.id === item!.ref)
    resolveItem(w, item.id, chat ? TOPICS[chat.topic].options(w, chat)[0].id : 'ok')
  }
  await openDay(w, ruleDecisions)
}

test('첫날은 입단식, 착용식, 기자회견 셋, 면담 둘을 끝내야 나머지 일정이 붙는다', async () => {
  const w = debutant()
  await openDay(w, ruleDecisions)
  expect(topics(w)).toEqual(['debut', 'debut.number', 'debut.hello', 'debut.strength', 'debut.goal', 'meet.role', 'meet.plan'])
  expect(w.agenda!.planned).toBe(false); expect(canPlay(w)).toBe(false)
  const text = w.agenda!.items[0].text
  expect(text).toContain('단장'); expect(text).toContain('스카우트'); expect(text).toContain('잘 부탁'); expect(text).toContain(npcOf(w, 'manager').name)
  for (const c of w.me.chats!) expect(chatLine(c).length).toBeGreaterThan(0)
  await finish(w)
  expect(w.agenda!.planned).toBe(true); expect(topics(w)).toContain('training')
  expect(w.me.number).toBeGreaterThan(0); expect(w.me.debut).toBeUndefined()
  expect(rosterRows(w, w.me.teamId).map(r => r.name).join()).not.toContain('undefined')
})
test('끝내기 전에는 빠른 진행을 할 수 없다', async () => {
  const w = debutant()
  await openDay(w, ruleDecisions)
  await expect(fastAgenda(w, 'week', ruleDecisions)).rejects.toThrow('면담')
  expect(w.agenda).toBeDefined()
})
test('새 게임 표시가 없는 저장은 입단식이 없고, 구단이 바뀌면 다음 아침에 면담만 한다', async () => {
  const w = newWorld(1)
  await openDay(w, ruleDecisions)
  expect(topics(w)).not.toContain('meet.role')
  const me = w.players[w.me.playerId]
  const other = Object.keys(w.clubs).find(k => k.endsWith(`:${w.me.level}`) && !k.startsWith(`${w.me.teamId}:`))!
  swapPlayers(w, w.me.playerId, w.clubs[other].find(id => w.players[id].position === me.position)!)
  delete w.agenda
  await openDay(w, ruleDecisions)
  expect(topics(w)).toEqual(['meet.role', 'meet.plan'])
  await finish(w)
  delete w.agenda
  await openDay(w, ruleDecisions)
  expect(topics(w)).not.toContain('meet.role')
})
test('선발 요청은 차이가 작으면 4주 선발, 크면 거절. 천천히는 출전을 줄이고 훈련 효과가 오른다', () => {
  const ask = (stance: string, id: string) => {
    const w = newWorld(1)
    queueMeeting(w)
    const chat = w.me.chats!.find(c => c.topic === 'meet.role')!
    chat.ctx.stance = stance
    const before = npcOf(w, 'manager').trust
    answerChat(w, chat.id, id)
    return { w, trust: npcOf(w, 'manager').trust - before }
  }
  const yes = ask('platoon', 'start')
  expect(yes.w.me.usage!.start).toBe(absDay(yes.w) + 28)
  const no = ask('backup', 'start')
  expect(no.w.me.usage).toBeUndefined(); expect(no.trust).toBeLessThan(0)
  const slow = ask('regular', 'slow')
  expect(slow.w.me.usage!.sit!.length).toBeGreaterThan(5)
  expect(slow.w.me.boosts![0]).toMatchObject({ rating: 'all', until: absDay(slow.w) + 28 })
  expect(ask('backup', 'follow').trust).toBeGreaterThan(0)
  const w = newWorld(1); queueMeeting(w)
  const opts = (stance: string) => { const c = w.me.chats!.find(x => x.topic === 'meet.role')!; c.ctx.stance = stance; return TOPICS['meet.role'].options(w, c).map(o => o.id) }
  expect(opts('regular')).toEqual(['follow', 'slow']); expect(opts('platoon')).toEqual(['follow', 'start', 'slow'])
})
test('육성 계획은 8주 동안 고른 능력의 훈련 효과를 올린다', () => {
  for (const input of [undefined, pitcherInput]) for (const id of ['weak', 'strong', 'widen']) {
    const w = newWorld(1, input)
    queueMeeting(w)
    const chat = w.me.chats!.find(c => c.topic === 'meet.plan')!
    answerChat(w, chat.id, id)
    if (id !== 'widen') expect(w.me.boosts![0]).toMatchObject({ rating: chat.ctx[id], until: absDay(w) + 56 })
    else if (input) expect(w.me.boosts![0].rating).toBe('stamina')
    else expect(w.status[w.me.playerId].practice).toHaveLength(1)
  }
})
