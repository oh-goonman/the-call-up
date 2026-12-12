import { currentItem, itemsFromEvents, resolveItem } from '../../src/career/agenda'
import { advanceWeek, stepDay } from '../../src/career/career'
import { answerChat, queueChat } from '../../src/career/chat'
import { ruleDecisions } from '../../src/career/decisions'
import { absDay, roll } from '../../src/career/form'
import { pursueTrade, tradeTalk } from '../../src/career/front-talks'
import { openTalks } from '../../src/career/talks'
import { moveMe } from '../../src/career/offseason'
import { OPTION_YEARS, SERVICE_DAYS_PER_YEAR } from '../../src/career/rules'
import { clubKey, type World } from '../../src/career/world'
import { TEAMS } from '../../src/data/teams'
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

const me = (w: World) => w.status[w.me.playerId]
const club = (w: World) => clubKey(w.me.teamId, w.me.level)
const benched = (w: World, n: number) => {
  w.me.log = Array.from({ length: n }, (_, d) => ({
    y: w.year, d, club: club(w), played: false, started: false, slot: null, role: null, bat: null, pitch: null,
  }))
  return w
}
const veteran = (w: World, wins = 24, losses = 36, years = 3) => {
  moveMe(w, 'MLB')
  w.standings[club(w)] = { ...w.standings[club(w)], w: wins, l: losses }
  me(w).mlbDays = years * SERVICE_DAYS_PER_YEAR
  return w
}

test('tradeTalk 조건', () => {
  expect(tradeTalk(newWorld(1))).toBeNull()
  expect(tradeTalk(benched(newWorld(1), 10))).toMatchObject({ topic: 'front.trade', p: 0.5 })
  expect(tradeTalk(benched(newWorld(1), 9))).toBeNull()
  for (const [seasons, found] of [[4, true], [3, false]] as const) {
    const w = newWorld(1)
    moveMe(w, 'AAA')
    me(w).proSeasons = seasons
    expect(tradeTalk(w) !== null).toBe(found)
  }
  expect(tradeTalk(veteran(newWorld(1)))).not.toBeNull()
  expect(tradeTalk(veteran(newWorld(1), 42, 58))).toBeNull()
  expect(tradeTalk(veteran(newWorld(1), 23, 36))).toBeNull()
  expect(tradeTalk(veteran(newWorld(1), 24, 36, 2))).toBeNull()
})

test('트레이드 마감 뒤·요청 중·IL·재발 방지 기간이면 대화가 없다', () => {
  for (const block of [
    (w: World) => { w.dayIndex = 180 },
    (w: World) => { w.me.tradeRequest = { club: club(w), until: absDay(w) + 30 } },
    (w: World) => { me(w).il = { days: 10 } as never },
    (w: World) => { w.me.cool = { 'front.trade': absDay(w) - 89 } },
  ]) {
    const w = benched(newWorld(1), 10)
    block(w)
    expect(tradeTalk(w)).toBeNull()
  }
})

const ask = (w: World) => queueChat(w, 'front.trade', '사실')

test('request: 30일 요청, 프런트·감독 신뢰가 내리고 논란이 생긴다', () => {
  const w = newWorld(1)
  const front = npcOf(w, 'front').trust, boss = npcOf(w, 'manager').trust
  answerChat(w, ask(w).id, 'request')
  expect(w.me.tradeRequest).toEqual({ club: club(w), until: absDay(w) + 30 })
  expect([npcOf(w, 'front').trust, npcOf(w, 'manager').trust]).toEqual([front - 8, boss - 5])
  expect(w.me.chats).toMatchObject([{ topic: 'media.controversy', facts: '트레이드를 요청했다는 이야기가 돌고 있습니다.' }])
})

test('대기 중인 논란이 있으면 하나 더 만들지 않는다', () => {
  const w = newWorld(1)
  queueChat(w, 'media.controversy', '부진')
  answerChat(w, ask(w).id, 'request')
  expect(w.me.chats).toHaveLength(1)
})

test('request 뒤에 논란 항목이 바로 이어 붙는다', () => {
  const w = newWorld(1)
  const items = itemsFromEvents(w, openTalks(benched(w, 10), [{ topic: 'front.trade', facts: '사실', p: 1 }], { fast: false, day: w.dayIndex }))
  items.push({ id: 'notice:9', kind: 'notice', title: '부상', text: '뒤', done: false })
  w.agenda = { year: w.year, dayIndex: w.dayIndex, stage: 'evening', planned: true, items, action: null, call: null, side: null, coached: false, report: null }
  expect(currentItem(w)).toMatchObject({ from: 'front', title: '이적' })
  resolveItem(w, currentItem(w)!.id, 'request')
  expect(currentItem(w)).toMatchObject({ kind: 'chat', from: 'media', title: '논란' })
  expect(new Set(w.agenda.items.map(i => i.id)).size).toBe(3)
  resolveItem(w, currentItem(w)!.id, 'quiet')
  expect(currentItem(w)!.id).toBe('notice:9')
})

test('stay와 자동 대답은 요청을 만들지 않는다', () => {
  const w = newWorld(1)
  const front = npcOf(w, 'front').trust
  answerChat(w, ask(w).id, 'stay')
  expect([w.me.tradeRequest, npcOf(w, 'front').trust, w.me.chats]).toEqual([undefined, front + 2, []])
  w.me.cool = {}
  openTalks(w, [{ topic: 'front.trade', facts: '사실', p: 1 }], { fast: true, day: w.dayIndex })
  expect([w.me.tradeRequest, w.me.chats]).toEqual([undefined, []])
})

/** trade.test.ts의 meWorld처럼 다른 구단의 한 명과 맞바꿀 수 있게 만든다 */
const partner = (w: World) => {
  const mine = w.me.teamId, y = mine === 'BOS' ? 'NYY' : 'BOS', id = w.me.playerId
  for (const t of TEAMS) w.standings[clubKey(t.id, 'MLB')] = { w: 70, l: 30, rs: 0, ra: 0 }
  w.standings[clubKey(mine, 'MLB')] = { w: 30, l: 70, rs: 0, ra: 0 }
  const b = w.clubs[clubKey(y, w.me.level)].find(x => w.players[x].position !== 'P')!
  w.players[b].position = w.players[id].position
  for (const [p, v] of [[w.players[b], 50], [w.players[id], 54]] as const)
    for (const k of Object.keys(p.bat) as (keyof typeof p.bat)[]) p.bat[k] = v
  w.players[id].age = 34; w.players[b].age = 20
  return w
}
/** dayIndex % 7 === 3이고 굴림이 want를 만족하는 날 */
const tradeDay = (w: World, want = (r: number) => r < 0.35) => {
  let d = 3
  while (!want(roll(w, 'front.trade', d))) d += 7
  return d
}
const requested = (day?: (w: World) => number) => {
  const w = partner(newWorld(1))
  w.dayIndex = day ? day(w) : tradeDay(w)
  w.me.tradeRequest = { club: club(w), until: absDay(w) + 30 }
  return w
}
const pursue = (w: World) => {
  const notes: string[] = []
  pursueTrade(w, (kind, text) => notes.push(`${kind}|${text}`))
  return notes
}

test('pursueTrade: 정해진 요일에 굴림이 통과한 날만 시도하고 성사되면 요청이 끝난다', () => {
  for (const day of [(w: World) => tradeDay(w) + 1, (w: World) => tradeDay(w, r => r >= 0.35)]) {
    const w = requested(day), team = w.me.teamId
    expect([pursue(w), w.me.teamId, !!w.me.tradeRequest]).toEqual([[], team, true])
  }
  const w = requested(), team = w.me.teamId
  const notes = pursue(w)
  expect(w.me.teamId).not.toBe(team)
  expect(notes).toEqual([expect.stringMatching(/^trade\|.*트레이드됐습니다\.$/)])
  expect(w.me.tradeRequest).toBeUndefined()
})

test('pursueTrade: 받는 팀이 없으면 소식 없이 요청이 남는다', () => {
  const w = requested()
  for (const k of Object.keys(w.clubs)) if (k !== club(w)) w.clubs[k] = []
  const news = w.news.length
  expect([pursue(w), w.news.length, !!w.me.tradeRequest]).toEqual([[], news, true])
})

test('pursueTrade: 거부권이면 동의 요청 하나, 다시 불러도 늘지 않는다', () => {
  const w = requested()
  me(w).mlbDays = 10 * SERVICE_DAYS_PER_YEAR
  w.me.teamSince = w.year - 10
  expect(pursue(w)).toEqual([expect.stringMatching(/^consent\|/)])
  expect(w.me.pendingTrade).not.toBeNull()
  expect(w.me.tradeRequest).toBeUndefined()
  expect(pursue(w)).toEqual([])
})

test('pursueTrade: 기한이 지났거나 클럽이 바뀌면 요청을 지운다', () => {
  for (const stale of [(w: World) => { w.me.tradeRequest!.until = absDay(w) - 1 }, (w: World) => moveMe(w, 'MLB')]) {
    const w = requested(), team = w.me.teamId
    stale(w)
    expect([pursue(w), w.me.teamId, w.me.tradeRequest]).toEqual([[], team, undefined])
  }
})

test('stepDay가 이적 대화를 열고 요청한 트레이드를 시도한다', async () => {
  const w = benched(newWorld(1), 10)
  moveMe(w, 'AAA')
  me(w).proSeasons = 4
  for (let i = 0; i < 10 && !w.me.cool?.['front.trade']; i++) await stepDay(w, { kind: 'rest' }, ruleDecisions)
  expect(w.me.cool?.['front.trade']).toBeDefined()

  const r = partner(newWorld(1)), team = r.me.teamId
  const d = tradeDay(r)
  r.dayIndex = d - 1
  r.me.tradeRequest = { club: club(r), until: absDay(r) + 30 }
  const { events } = await stepDay(r, { kind: 'rest' }, ruleDecisions)
  expect(events).toContainEqual(expect.objectContaining({ kind: 'trade', from: 'front' }))
  expect(r.me.teamId).not.toBe(team)
})
