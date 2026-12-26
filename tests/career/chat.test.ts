import { answerChat, autoAnswer, chatGone, chatLine, isCool, queueChat, TOPICS, type Chat, type TopicId } from '../../src/career/chat'
import { CHAT_LINES } from '../../src/career/chat-lines'
import { lines } from '../../src/career/decisions'
import { absDay } from '../../src/career/form'
import { nextGameDay } from '../../src/career/lineup'
import type { World } from '../../src/career/world'
import { npcOf, type NpcRole } from '../../src/npc/state'
import { newWorld, pitcherInput } from './fixtures'

/** 그 NPC 신뢰를 정해 두고 대화를 하나 만들어 대답한다 */
function play(topic: TopicId, option: string, o: { trust?: number; pitcher?: boolean; ctx?: Chat['ctx']; setup?: (w: World) => void } = {}) {
  const w = newWorld(1, o.pitcher ? pitcherInput : {})
  const roles: NpcRole[] = ['manager', 'coach', 'media']
  for (const r of roles) npcOf(w, r).trust = o.trust ?? 50
  o.setup?.(w)
  const chat = queueChat(w, topic, '사실', o.ctx)
  answerChat(w, chat.id, option)
  const trust = (r: NpcRole) => npcOf(w, r).trust - (o.trust ?? 50)
  return { w, me: w.me, st: w.status[w.me.playerId], trust, today: absDay(w), next: absDay(w, nextGameDay(w)) }
}
const HIGH = 90, LOW = 10

test('usage.bench: 선택지마다 표의 효과가 난다', () => {
  expect(play('usage.bench', 'accept').trust('manager')).toBe(2)
  const high = play('usage.bench', 'ask', { trust: HIGH })
  expect(high.me.usage).toMatchObject({ start: high.next })
  expect(high.trust('manager')).toBe(0)
  const low = play('usage.bench', 'ask', { trust: LOW })
  expect(low.me.usage).toBeUndefined()
  expect(low.trust('manager')).toBe(-3)
})
test('usage.slot: 선택지마다 표의 효과가 난다', () => {
  const ctx = { oldSlot: 3, newSlot: 7 }
  expect(play('usage.slot', 'accept', { ctx }).trust('manager')).toBe(2)
  const hit = play('usage.slot', 'old', { ctx, trust: HIGH })
  expect(hit.me.usage!.order).toEqual({ delta: -4, until: hit.today + 14 })
  const toPen = play('usage.slot', 'old', { pitcher: true, trust: HIGH, ctx: { oldRole: 'SP', newRole: 'RP' } })
  expect(toPen.me.usage!.start).toBe(toPen.today + 14)
  const toRot = play('usage.slot', 'old', { pitcher: true, trust: HIGH, ctx: { oldRole: 'RP', newRole: 'SP' } })
  expect(toRot.me.usage!.pen).toBe(toRot.today + 14)
  const low = play('usage.slot', 'old', { ctx, trust: LOW })
  expect(low.me.usage).toBeUndefined()
  expect(low.trust('manager')).toBe(-3)
})
test('form.shortCold: 선택지마다 표의 효과가 난다', () => {
  const more = play('form.shortCold', 'more')
  expect(more.me.boosts).toEqual([{ rating: 'all', mult: 1.5, until: more.today + 14, uses: 1 }])
  const rest = play('form.shortCold', 'rest', { setup: w => { w.status[w.me.playerId].fatigue = 50 } })
  expect(rest.me.usage!.sit).toEqual([rest.next])
  expect(rest.st.fatigue).toBe(30)
  expect(play('form.shortCold', 'rest').st.fatigue).toBe(0)
})
test('form.shortHot: 선택지마다 표의 효과가 난다', () => {
  expect(play('form.shortHot', 'team').trust('manager')).toBe(2)
  const keep = play('form.shortHot', 'keep', { setup: w => { w.status[w.me.playerId].fatigue = 95 } })
  expect(keep.me.usage!.start).toBe(keep.today + 3)
  expect(keep.st.fatigue).toBe(100)
})
test('form.longCold: 선택지마다 표의 효과가 난다', () => {
  const high = play('form.longCold', 'stay', { trust: HIGH })
  expect(high.me.usage).toBeUndefined()
  expect(high.trust('manager')).toBe(0)
  const low = play('form.longCold', 'stay', { trust: LOW })
  expect(low.me.usage).toMatchObject({ order: { delta: 3, until: low.today + 14 }, sit: [low.next] })
  const lowP = play('form.longCold', 'stay', { trust: LOW, pitcher: true })
  expect(lowP.me.usage!.pen).toBe(lowP.today + 14)
  expect(lowP.me.usage!.sit).toBeUndefined()
  for (const pitcher of [false, true]) {
    const r = play('form.longCold', 'lower', { pitcher })
    expect(r.trust('manager')).toBe(3)
    expect(r.me.usage).toMatchObject(pitcher ? { pen: r.today + 14 } : { order: { delta: 3, until: r.today + 14 } })
    expect(r.me.boosts).toEqual([{ rating: 'all', mult: 1.5, until: r.today + 14 }])
  }
})
test('form.longHot: 선택지마다 표의 효과가 난다', () => {
  expect(play('form.longHot', 'same').trust('manager')).toBe(2)
  const high = play('form.longHot', 'ask', { trust: HIGH })
  expect(high.me.usage!.order).toEqual({ delta: -3, until: high.today + 14 })
  const highP = play('form.longHot', 'ask', { trust: HIGH, pitcher: true })
  expect(highP.me.usage!.start).toBe(highP.today + 14)
  const low = play('form.longHot', 'ask', { trust: LOW })
  expect(low.me.usage).toBeUndefined()
  expect(low.trust('manager')).toBe(-3)
})
test('coach.direction: 선택지마다 표의 효과가 난다', () => {
  const ctx = { weak: 'eye', strong: 'speed', days: 25 }
  for (const [option, rating] of [['weak', 'eye'], ['strong', 'speed']]) {
    const r = play('coach.direction', option, { ctx })
    expect(r.me.boosts).toEqual([{ rating, mult: 1.5, until: r.today + 25 }])
  }
})
test('coach.tech: 선택지마다 표의 효과가 난다', () => {
  const ctx = { rating: 'contact' }
  const follow = play('coach.tech', 'follow', { ctx })
  expect(follow.me.boosts).toEqual([{ rating: 'contact', mult: 1.5, until: follow.today + 14 }])
  expect(follow.st.adaptDays).toBe(3)
  expect(play('coach.tech', 'follow', { ctx, setup: w => { w.status[w.me.playerId].adaptDays = 20 } }).st.adaptDays).toBe(20)
  const own = play('coach.tech', 'own', { ctx })
  expect(own.trust('coach')).toBe(-4)
  expect(own.me.boosts).toBeUndefined()
})
test('coach.position: 선택지마다 표의 효과가 난다', () => {
  const setup = (w: World) => { w.status[w.me.playerId].practice = ['3B', '2B']; w.players[w.me.playerId].posSkill!['3B'] = 55 }
  const go = play('coach.position', 'continue', { ctx: { pos: '3B' }, setup })
  expect(go.me.boosts).toEqual([{ rating: 'fielding', mult: 1.5, until: go.today + 14 }])
  expect(go.me.posMark).toEqual({ '3B': 55 })
  expect(go.st.practice).toEqual(['3B', '2B'])
  const focus = play('coach.position', 'focus', { ctx: { pos: '3B' }, setup })
  expect(focus.st.practice).toEqual(['2B'])
  expect(focus.st.exp.fielding).toBe(6)
  expect(focus.me.posMark).toEqual({ '3B': 55 })
})
test('media.interview: 선택지마다 표의 효과가 난다', () => {
  const pop = newWorld(1).me.popularity
  const team = play('media.interview', 'team')
  expect([team.trust('manager'), team.me.popularity]).toEqual([2, pop])
  const self = play('media.interview', 'self')
  expect([self.trust('manager'), self.me.popularity]).toEqual([-2, pop + 3])
  const quiet = play('media.interview', 'quiet')
  expect([quiet.trust('manager'), quiet.me.popularity]).toEqual([0, pop])
})
test('media.interview: 부진한 날은 선택지와 효과가 다르다', () => {
  const pop = newWorld(1).me.popularity, bad = { ctx: { good: 0 } }
  const own = play('media.interview', 'own', bad)
  expect([own.trust('manager'), own.me.popularity]).toEqual([2, pop + 1]) // 책임지는 대답은 감독도 팬도 좋게 본다
  const deflect = play('media.interview', 'deflect', bad)
  expect([deflect.trust('manager'), deflect.me.popularity]).toEqual([-3, pop + 2])
  const quiet = play('media.interview', 'quiet', bad)
  expect([quiet.trust('manager'), quiet.me.popularity]).toEqual([0, pop])
  expect(() => play('media.interview', 'team', bad)).toThrow()
})
test('media.controversy: 선택지마다 표의 효과가 난다', () => {
  const pop = newWorld(1).me.popularity
  const honest = play('media.controversy', 'honest')
  expect([honest.trust('manager'), honest.trust('coach'), honest.me.popularity]).toEqual([-3, -3, pop + 3])
  const cover = play('media.controversy', 'cover')
  expect([cover.trust('manager'), cover.trust('coach'), cover.me.popularity]).toEqual([3, 0, pop])
  const quiet = play('media.controversy', 'quiet')
  expect([quiet.trust('manager'), quiet.trust('coach'), quiet.me.popularity]).toEqual([0, 0, pop])
})

test('answerChat: 없는 대화나 선택지는 예외이고 상태가 변하지 않는다', () => {
  const w = newWorld(1)
  const chat = queueChat(w, 'usage.bench', '사실')
  const before = JSON.stringify(w)
  expect(() => answerChat(w, 'nope', 'accept')).toThrow()
  expect(() => answerChat(w, chat.id, 'nope')).toThrow()
  expect(JSON.stringify(w)).toBe(before)
})
test('답하면 me.chats에서 빠지고 기억과 소식에 남는다', () => {
  const w = newWorld(1)
  const chat = queueChat(w, 'usage.bench', '오늘은 선발에서 빠졌습니다.')
  expect(chat).toMatchObject({ id: `${absDay(w)}:usage.bench`, role: 'manager', title: '기용', line: null, ctx: {} })
  expect(w.me.chats).toEqual([chat])
  answerChat(w, chat.id, 'accept')
  expect(w.me.chats).toEqual([])
  expect(npcOf(w, 'manager').memory.at(-1)).toBe('기용: 알겠습니다. 기회가 오면 바로 뛸 수 있게 준비하고 있겠습니다.')
  expect(w.news.at(-1)!.text).toBe('감독 기용: 알겠습니다. 기회가 오면 바로 뛸 수 있게 준비하고 있겠습니다.')
  expect(() => answerChat(w, chat.id, 'accept')).toThrow()
})
const AUTO: Record<TopicId, string> = {
  'usage.bench': 'accept', 'usage.slot': 'accept', 'usage.pen': 'accept', 'debut.hello': 'humble', 'debut.strength': 'humble', 'debut.goal': 'humble', 'meet.team': 'follow',
  'form.shortCold': 'more', 'form.shortHot': 'team', 'form.longCold': 'stay', 'form.longHot': 'same',
  'slump.body': 'push', 'slump.confidence': 'talk', 'slump.pressure': 'own', 'slump.luck': 'trust', 'slump.tactic': 'accept', 'slump.skill': 'basics',
  'coach.direction': 'weak', 'coach.tech': 'follow', 'coach.position': 'continue',
  'media.interview': 'quiet', 'media.controversy': 'quiet',
  'medical.injury': 'full', 'medical.rehab': 'slow', 'medical.fatigue': 'fine', 'medical.wear': 'fine', 'medical.checkup': 'same',
  'front.notice': 'ready', 'front.trade': 'stay', 'front.review': 'meet',
}
test.each([[HIGH, 'stay'], [LOW, 'lower']])('장기 부진의 자동 대답은 신뢰 %i이면 %s, 나머지 주제는 고정', (trust, longCold) => {
  const w = newWorld(1)
  npcOf(w, 'manager').trust = trust
  for (const topic of Object.keys(TOPICS) as TopicId[]) {
    const chat = queueChat(w, topic, '사실')
    expect([topic, TOPICS[topic].options(w, chat).filter(o => o.auto).map(o => o.id)])
      .toEqual([topic, [topic === 'form.longCold' ? longCold : AUTO[topic]]])
  }
})
test.each<[string, (w: World) => void]>([
  ['팀', w => { w.me.teamId = w.me.teamId === 'NYY' ? 'BOS' : 'NYY' }],
  ['레벨', w => { w.me.level = w.me.level === 'MLB' ? 'AAA' : 'MLB' }],
  ['FA', w => { w.me.freeAgent = true }],
])('%s 변화 뒤의 대답은 효과 없이 대화만 버린다', (_, move) => {
  const w = newWorld(1)
  const chat = queueChat(w, 'usage.bench', '사실')
  move(w)
  npcOf(w, 'manager').trust = 90
  const news = w.news.length
  answerChat(w, chat.id, 'ask')
  expect([w.me.chats, w.me.usage, npcOf(w, 'manager').trust, npcOf(w, 'manager').memory, w.news.length]).toEqual([[], undefined, 90, [], news])
})
test('클럽이 없는 옛 저장의 대화는 그대로 적용된다', () => {
  const w = newWorld(1)
  const chat = queueChat(w, 'usage.bench', '사실')
  delete chat.club
  w.me.level = w.me.level === 'MLB' ? 'AAA' : 'MLB'
  const trust = npcOf(w, 'manager').trust
  answerChat(w, chat.id, 'accept')
  expect(npcOf(w, 'manager').trust).toBe(trust + 2)
})
test('autoAnswer는 auto 선택지를 쓴다', () => {
  const w = newWorld(1)
  for (const topic of Object.keys(TOPICS) as TopicId[]) {
    const chat = queueChat(w, topic, '사실', { weak: 'eye', strong: 'speed', days: 21, rating: 'eye', pos: '3B', oldSlot: 3, newSlot: 6 })
    const auto = TOPICS[topic].options(w, chat).filter(o => o.auto)
    expect(auto).toHaveLength(1)
    autoAnswer(w, chat)
    expect(npcOf(w, chat.role).memory.at(-1)).toBe(`${chat.title}: ${auto[0].label}`.slice(0, 60))
  }
  expect(w.me.chats).toEqual([])
})
test('queueChat은 cool을 기록하고 isCool이 기간 안에서 참', () => {
  const w = newWorld(1)
  w.dayIndex = 10
  expect(isCool(w, 'usage.bench', 10)).toBe(false)
  queueChat(w, 'usage.bench', '사실')
  expect(w.me.cool).toEqual({ 'usage.bench': absDay(w) })
  expect(isCool(w, 'usage.bench', 23)).toBe(true)
  expect(isCool(w, 'usage.bench', 24)).toBe(false)
  expect(isCool(w, 'usage.bench', 24, 20)).toBe(true)
  w.year++
  expect(isCool(w, 'usage.bench', 0)).toBe(false)
})

const at = (topic: TopicId, day: number, ctx: Chat['ctx'] = {}): Chat => ({ id: `${day}:${topic}`, topic, role: TOPICS[topic].role, title: '', facts: '', line: null, ctx })
const spread = (topic: TopicId, ctx?: Chat['ctx']) => new Set(Array.from({ length: 24 }, (_, day) => chatLine(at(topic, day, ctx))))

test('모든 대화는 틀에서 대사를 고르고 날마다 달라진다', () => {
  // 입단·면담 대화는 상황을 넣어 만든 대사(line)를 쓴다
  for (const topic of (Object.keys(TOPICS) as TopicId[]).filter(t => !/^(debut|meet)\./.test(t))) expect(spread(topic).size, topic).toBeGreaterThanOrEqual(10)
  for (const [key, list] of Object.entries(CHAT_LINES)) expect(new Set(list).size, key).toBe(list.length)
  expect(chatLine(at('usage.bench', 3))).toBe(chatLine(at('usage.bench', 3)))
})
test('상황이 다르면 다른 틀을 쓴다', () => {
  const apart = (topic: TopicId, a: Chat['ctx'], b: Chat['ctx']) => { const x = spread(topic, a); expect([...spread(topic, b)].filter(l => x.has(l)), topic).toEqual([]) }
  apart('usage.slot', { oldSlot: 8, newSlot: 3 }, { oldSlot: 3, newSlot: 8 })
  // 1번→4번은 숫자가 커져도 중심 타선행이지 하위 타선행이 아니다
  apart('usage.slot', { oldSlot: 1, newSlot: 4 }, { oldSlot: 3, newSlot: 8 })
  apart('usage.slot', { oldSlot: 4, newSlot: 1 }, { oldSlot: 1, newSlot: 4 })
  apart('usage.slot', { oldRole: 'RP', newRole: 'SP' }, { oldRole: 'SP', newRole: 'RP' })
  apart('media.interview', { good: 1 }, { good: 0 })
  apart('front.review', { good: 1 }, { good: 0 })
  apart('front.review', { good: 0, even: 1 }, { good: 0 })
  apart('coach.tech', { rating: 'control' }, { rating: 'contact' })
  apart('coach.tech', { rating: 'power' }, { rating: 'movement' })
})
test('미리 정해진 대사가 있으면 그것을 보여 준다', () => {
  expect(chatLine({ ...at('medical.injury', 0), line: '진단입니다' })).toBe('진단입니다')
})
test('문장 목록이 없는 저장된 대화도 하루 화면에서 표시된다', () => {
  expect(chatLine({ ...at('meet.team', 0), facts: '새 팀과의 면담입니다.' })).toBe('새 팀과의 면담입니다.')
  expect(chatLine({ ...at('usage.pen', 0, { move: 'unknown' }), facts: '보직이 바뀌었습니다.' })).toBe('보직이 바뀌었습니다.')
})
test('부상 진단과 구단 통보도 여러 문장을 돌려 쓴다', () => {
  const days = Array.from({ length: 12 }, (_, i) => i)
  const medical = days.map(seed => lines.medical('햄스트링', 7, seed))
  for (const l of medical) { expect(l).toContain('햄스트링'); expect(l).toContain('7일') }
  expect(new Set(medical).size).toBeGreaterThanOrEqual(6)
  for (const move of ['promote', 'demote', 'hold', 'trade'] as const) expect(new Set(days.map(seed => lines.front(move, seed))).size, move).toBeGreaterThanOrEqual(6)
})

test('메디컬 대화는 클럽을 옮겨도 남고, 감독 대화는 사라진다', () => {
  const w = newWorld(1)
  const medical = queueChat(w, 'medical.injury', '사실'), manager = queueChat(w, 'usage.bench', '사실')
  w.me.level = w.me.level === 'MLB' ? 'AAA' : 'MLB'
  expect([chatGone(w, medical), chatGone(w, manager)]).toEqual([false, true])
})
