import { currentItem, itemsFromEvents, resolveItem } from '../../src/career/agenda'
import { stepDay } from '../../src/career/career'
import { answerChat, queueChat } from '../../src/career/chat'
import { ruleDecisions } from '../../src/career/decisions'
import { absDay, roll } from '../../src/career/form'
import { pursueTrade, reviewTalk, tradeTalk } from '../../src/career/front-talks'
import { openTalks } from '../../src/career/talks'
import { moveMe } from '../../src/career/offseason'
import { OPTION_YEARS, SERVICE_DAYS_PER_YEAR } from '../../src/career/rules'
import { clubKey, emptyStat, type World, myStatus } from '../../src/career/world'
import { TEAMS } from '../../src/data/teams'
import { npcOf } from '../../src/npc/state'
import { newWorld, playedLog, nextWeek, strongMe } from './fixtures'

const says = (move: 'promote' | 'demote') => ({ ...ruleDecisions, front: async () => ({ move, line: '테스트 대사' }) })
/** 다음 stepDay가 프런트 점검일(dayIndex % 14 === 0)이 되게 한다 */
const checkDay = async (w: World, move: 'promote' | 'demote') => { w.dayIndex = 13; playedLog(w, 90); return (await stepDay(w, { kind: 'rest' }, says(move))).events }

const cases = [
  ['promotion', 'promote', (_: World) => {}],
  ['demotion', 'demote', (w: World) => moveMe(w, 'MLB')],
  ['dfa', 'demote', (w: World) => { moveMe(w, 'MLB'); w.status[w.me.playerId].optionsUsed = OPTION_YEARS }],
] as const

test('승격·강등·DFA는 통보 대화가 붙는다', async () => {
  for (const [kind, move, setup] of cases) {
    const w = strongMe(newWorld(1))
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
    const w = strongMe(newWorld(1))
    await checkDay(w, 'promote')
    const before = npcOf(w, 'front').trust
    answerChat(w, w.me.chats!.find(c => c.topic === 'front.notice')!.id, option)
    expect(npcOf(w, 'front').trust).toBe(before + delta)
  }
})

test('동의 요청은 대화 없이 그대로', async () => {
  const w = newWorld(1)
  moveMe(w, 'MLB')
  w.status[w.me.playerId].contract = { salaryK: 1000, yearsLeft: 1, noDemotion: true } // 강등 금지 조항이면 동의가 필요하다
  const events = await checkDay(w, 'demote')
  const consent = events.find(e => e.kind === 'consent')!
  expect(consent.from).toBe('front')
  expect(consent.chat).toBeUndefined()
  expect(w.me.chats?.some(c => c.topic === 'front.notice') ?? false).toBe(false)
})

test('비시즌 advanceWeek는 통보 대화를 만들지 않는다', async () => {
  const w = strongMe(newWorld(1))
  w.phase = 'offseason'
  w.offseasonWeek = 2
  playedLog(w, 90)
  const events = await nextWeek(w, says('promote'))
  expect(events.some(e => e.kind === 'promotion')).toBe(true)
  expect(w.me.chats ?? []).toEqual([])
})

test('일정에서는 프런트: 통보 항목', async () => {
  const w = strongMe(newWorld(1))
  const items = itemsFromEvents(w, await checkDay(w, 'promote'))
  expect(items).toContainEqual(expect.objectContaining({ kind: 'chat', from: 'front', title: '통보' }))
})

const club = (w: World) => clubKey(w.me.teamId, w.me.level)
const rated = (w: World, value: number) => {
  const p = w.players[w.me.playerId]
  for (const set of [p.bat, p.pitch]) if (set) for (const k of Object.keys(set)) (set as unknown as Record<string, number>)[k] = value
  return w
}
const benched = (w: World, n: number) => {
  w.me.log = Array.from({ length: n }, (_, d) => ({
    y: w.year, d, club: club(w), played: false, started: false, slot: null, role: null, bat: null, pitch: null,
  }))
  return w
}
const veteran = (w: World, wins = 24, losses = 36, years = 3) => {
  moveMe(w, 'MLB')
  w.standings[club(w)] = { ...w.standings[club(w)], w: wins, l: losses }
  myStatus(w).mlbDays = years * SERVICE_DAYS_PER_YEAR
  return w
}

test('중간 평가는 100일째부터 연 1회', () => {
  const w = newWorld(1)
  w.dayIndex = 99
  expect(reviewTalk(w, 'mid')).toBeNull()
  w.dayIndex = 100
  expect(reviewTalk(w, 'mid')).toMatchObject({ topic: 'front.review', p: 1 })
  answerChat(w, queueChat(w, 'front.review', '사실', { good: 0 }).id, 'meet')
  w.dayIndex = 150
  expect(reviewTalk(w, 'mid')).toBeNull()
  w.year++
  w.dayIndex = 100
  expect(reviewTalk(w, 'mid')).not.toBeNull()
})

test('평가는 능력치가 아니라 시즌 성적으로 세 단계로 갈리고 은퇴·FA에게는 없다', () => {
  const lines = { good: { h: 100, d: 20, hr: 15, bb: 30 }, bad: { h: 40, d: 4, hr: 0, bb: 8 } }
  for (const [line, ctx, text] of [['good', { good: 1 }, '기대 이상'], ['bad', { good: 0 }, '기대 이하'], [null, { good: 0, even: 1 }, '기대 수준']] as const) {
    const w = rated(newWorld(1), line === 'good' ? 20 : 80) // 능력치는 반대로 준다
    if (line) w.stats[w.me.playerId] = { ...emptyStat(), g: 70, bat: { ...emptyStat().bat, pa: 300, ab: 270, ...lines[line] } }
    const talk = reviewTalk(w, 'end')!
    expect(talk.ctx).toEqual(ctx)
    expect(talk.facts).toMatch(new RegExp(`^시즌 종료 평가: ${text}\\.`))
    w.dayIndex = 100
    expect(reviewTalk(w, 'mid')!.facts).toContain(`시즌 중간 평가: ${text}`)
  }
  for (const out of ['retired', 'freeAgent'] as const) {
    const w = newWorld(1)
    w.me[out] = true
    expect(reviewTalk(w, 'end')).toBeNull()
  }
})

test('stepDay: 100일째 뒤 첫 경기에 중간 평가가 열린다', async () => {
  const w = newWorld(1)
  w.dayIndex = 100
  for (let i = 0; i < 10 && !w.me.cool?.['front.review']; i++) await stepDay(w, { kind: 'rest' }, ruleDecisions)
  expect(w.me.chats).toContainEqual(expect.objectContaining({ topic: 'front.review', title: '평가', role: 'front' }))
})

test('정규시즌 마지막 날에 종료 평가 항목이 생긴다', async () => {
  const w = newWorld(1)
  w.dayIndex = w.schedule.length - 1
  const { events } = await stepDay(w, { kind: 'rest' }, ruleDecisions)
  expect(w.phase).toBe('postseason')
  const chat = w.me.chats!.find(c => c.topic === 'front.review')!
  expect(chat.facts).toContain('시즌 종료 평가')
  expect(events).toContainEqual(expect.objectContaining({ kind: 'chat', from: 'front', chat: chat.id }))
})

test('빠르게 넘기기는 meet으로 자동 처리', async () => {
  const w = newWorld(1)
  w.dayIndex = w.schedule.length - 1
  const front = npcOf(w, 'front').trust
  await stepDay(w, { kind: 'rest' }, ruleDecisions, { fast: true })
  expect([npcOf(w, 'front').trust, w.me.chats?.some(c => c.topic === 'front.review'), w.me.talks]).toEqual([front + 2, false, []])
})

/** 연장 조건(서비스 3년, 잔여 2년)을 갖추고 연장 굴림이 want를 만족하는 날 */
const extendable = (years = 3, yearsLeft = 2, want = (r: number) => r < 0.5) => {
  const w = newWorld(1)
  myStatus(w).mlbDays = years * SERVICE_DAYS_PER_YEAR
  myStatus(w).contract = { salaryK: 1000, yearsLeft }
  w.dayIndex = 100
  while (!want(roll(w, 'review.ext', w.dayIndex))) w.dayIndex++
  return w
}
const review = (w: World, option: 'meet' | 'better', good: 0 | 1) => answerChat(w, queueChat(w, 'front.review', '사실', { good }).id, option)

test('meet은 프런트 +2, 평가가 나쁜데 better면 -5', () => {
  for (const [option, delta] of [['meet', 2], ['better', -5]] as const) {
    const w = extendable(), front = npcOf(w, 'front').trust
    review(w, option, 0)
    expect([npcOf(w, 'front').trust, w.me.talks]).toEqual([front + delta, []])
  }
})

test('평가가 좋고 조건과 굴림이 맞으면 연장 협상이 열린다', () => {
  const w = extendable(), front = npcOf(w, 'front').trust
  review(w, 'better', 1)
  expect(w.me.talks).toMatchObject([{ kind: 'extension', teamId: w.me.teamId, state: 'open', deadlineWeek: null }])
  expect([w.me.extensionAsked, npcOf(w, 'front').trust]).toEqual([0, front])
  expect(w.news.map(n => n.text)).toContain('구단이 연장 협상을 제안했습니다')
})

test('연장 조건이 안 되면 신뢰는 그대로이고 소식만 남는다', () => {
  const talking = extendable()
  review(talking, 'better', 1)
  for (const w of [extendable(3, 3), extendable(2), extendable(3, 2, r => r >= 0.5), talking]) {
    const talks = structuredClone(w.me.talks), front = npcOf(w, 'front').trust
    review(w, 'better', 1)
    expect([w.me.talks, npcOf(w, 'front').trust]).toEqual([talks, front])
    expect(w.news.some(n => n.text === '지금은 연장을 논의하기 어렵다고 합니다')).toBe(true)
  }
})

test('tradeTalk 조건', () => {
  expect(tradeTalk(newWorld(1))).toBeNull()
  expect(tradeTalk(benched(newWorld(1), 10))).toMatchObject({ topic: 'front.trade', p: 0.5 })
  expect(tradeTalk(benched(newWorld(1), 9))).toBeNull()
  for (const [seasons, found] of [[4, true], [3, false]] as const) {
    const w = newWorld(1)
    moveMe(w, 'AAA')
    myStatus(w).proSeasons = seasons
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
    (w: World) => { myStatus(w).il = { days: 10 } as never },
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
  w.agenda = { year: w.year, dayIndex: w.dayIndex, stage: 'evening', planned: true, items, action: null, call: null, side: null, report: null }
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

test('pursueTrade: 이적시장에 실을 문구는 A ↔ B: 내 선수 ↔ 상대 선수 형식이다', () => {
  const w = requested(), name = w.players[w.me.playerId].name
  const official: (string | undefined)[] = []
  pursueTrade(w, (_kind, _text, _from, _veto, o) => official.push(o?.text))
  expect(official).toEqual([expect.stringMatching(new RegExp(`^.+ ↔ .+: ${name} ↔ .+`))])
})

test('pursueTrade: 정해진 요일에 굴림이 통과한 날만 시도하고 성사되면 요청이 끝난다', () => {
  for (const day of [(w: World) => tradeDay(w) + 1, (w: World) => tradeDay(w, r => r >= 0.35)]) {
    const w = requested(day), team = w.me.teamId
    expect([pursue(w), w.me.teamId, !!w.me.tradeRequest]).toEqual([[], team, true])
  }
  const w = requested(), team = w.me.teamId
  const notes = pursue(w)
  expect(w.me.teamId).not.toBe(team)
  expect(notes).toEqual([expect.stringMatching(/^trade\|.*트레이드됐습니다\./)])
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
  myStatus(w).mlbDays = 10 * SERVICE_DAYS_PER_YEAR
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
  myStatus(w).proSeasons = 4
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
