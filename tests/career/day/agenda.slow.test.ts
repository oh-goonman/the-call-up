import { absDay } from '../../../src/career/form'
import { canNextDay, canPlay, chatOf, chooseTraining, currentItem, isDone, isWelcome, itemsFromEvents, fastAgenda, liveText, nextDay, openDay, resolveItem, runDay } from '../../../src/career/agenda'
import { queueChat, TOPICS, type TopicId } from '../../../src/career/chat'
import { dayBrief, respondConsent, respondPosition, stepDay, todaysGame } from '../../../src/career/career'
import { ruleDecisions, type Decisions } from '../../../src/career/decisions'
import { openFreeAgency, signWith } from '../../../src/career/my-contract'
import { openTalk } from '../../../src/career/negotiation'
import { POSITION_KO } from '../../../src/career/rules'
import { moveMe } from '../../../src/career/offseason'
import { settleWaivers } from '../../../src/career/waivers'
import { clubKey, type World } from '../../../src/career/world'
import { teamDisplayName, TEAMS } from '../../../src/data/teams'
import { npcOf } from '../../../src/npc/state'
import { fromJson, toJson } from '../../../src/save'
import { addRisk } from '../../../src/career/medical'
import { asksFor } from '../../../src/career/requests'
import { newWorld, pitcherInput, strongMe, REST } from '../../support/career'

const D = ruleDecisions
const kinds = (w: World) => w.agenda!.items.map(i => i.kind)
async function toDay(w: World, want: (b: ReturnType<typeof dayBrief>) => boolean): Promise<void> {
  for (let i = 0; i < 150; i++) {
    if (want(dayBrief(w))) return
    await stepDay(w, REST, D, { fast: true })
  }
  throw new Error('원하는 날을 찾지 못했습니다')
}
/** 구단을 옮긴 아침의 감독 면담을 끝내고 그날 일정을 연다 */
async function meet(w: World, d: Decisions = D): Promise<void> {
  await openDay(w, d)
  for (let i = currentItem(w); i && isWelcome(i); i = currentItem(w)) resolveItem(w, i.id, i.kind === 'number' ? 'ok' : TOPICS[chatOf(w, i)!.topic].options(w, chatOf(w, i)!)[0].id)
  await openDay(w, d)
}
const gameDay = (w: World) => toDay(w, b => !!b.game && !b.game.weather?.rain && !b.injury)
/** 지금 항목들을 'game' 앞까지(저녁이면 끝까지) 처리한다 */
async function clear(w: World, d: Decisions = D): Promise<void> {
  for (;;) {
    if (w.agenda!.stage === 'morning') await openDay(w, d)
    const item = currentItem(w)
    if (!item || item.kind === 'game') return
    if (item.kind === 'training') await chooseTraining(w, REST)
    else if (item.kind === 'chat') resolveItem(w, item.id, TOPICS[chatOf(w, item)!.topic].options(w, chatOf(w, item)!)[0].id)
    else resolveItem(w, item.id, ['position', 'consent', 'trade'].includes(item.kind) ? 'no' : item.kind === 'choice' || item.kind === 'talk' ? 'later' : 'ok')
  }
}
async function fullDay(w: World): Promise<void> {
  await openDay(w, D); await clear(w); await runDay(w, D); await clear(w); nextDay(w)
}

test('경기일 아침: 팀 미팅 → 훈련 → 경기 순서', async () => {
  const w = newWorld(1); await gameDay(w)
  const a = await openDay(w, D)
  expect(kinds(w)).toEqual(['meeting', 'training', 'game'])
  expect(a.stage).toBe('morning'); expect(a.side).not.toBeNull(); expect(a.items[0].text).toMatch(/홈|원정/)
  expect(await openDay(w, D)).toBe(a)
})
test('앞 항목을 안 끝내면 runDay가 예외, 상태 불변', async () => {
  const w = newWorld(1); await gameDay(w); await openDay(w, D)
  const before = JSON.stringify(w), day = w.dayIndex
  await expect(runDay(w, D)).rejects.toThrow()
  expect(() => resolveItem(w, w.agenda!.items[1].id, 'ok')).toThrow()
  await expect(chooseTraining(w, REST)).rejects.toThrow()
  expect(() => nextDay(w)).toThrow()
  expect(w.dayIndex).toBe(day); expect(JSON.stringify(w)).toBe(before)
})
test('훈련은 한 번만 고르고, runDay에서 한 번만 적용된다', async () => {
  const w = newWorld(1); await gameDay(w); await openDay(w, D)
  resolveItem(w, currentItem(w)!.id, 'ok')
  const before = JSON.stringify(w)
  await expect(chooseTraining(w, { kind: 'pitching' })).rejects.toThrow('야수')
  expect(JSON.stringify(w)).toBe(before)
  const plain = JSON.parse(before) as World
  await chooseTraining(w, { kind: 'batting' })
  await expect(chooseTraining(w, REST)).rejects.toThrow()
  expect(canPlay(w)).toBe(true)
  const a = w.agenda!
  await runDay(w, D)
  await stepDay(plain, { kind: 'batting' }, D, { prepared: { call: a.call, mySide: a.side } })
  expect(w.status).toEqual(plain.status); expect(w.stats).toEqual(plain.stats)
  expect(a.stage).toBe('evening'); expect(a.report).not.toBeNull(); expect(a.items.find(i => i.kind === 'game')!.done).toBe(true)
  await expect(runDay(w, D)).rejects.toThrow()
})
test('포지션 권유는 팀 미팅 뒤, yes면 수락', async () => {
  const w = newWorld(1); await gameDay(w)
  w.me.pendingOffer = { kind: 'expand', position: '1B', reason: 'opportunity' }
  await openDay(w, D)
  expect(kinds(w)).toEqual(['meeting', 'position', 'training', 'game'])
  resolveItem(w, currentItem(w)!.id, 'ok')
  expect(() => resolveItem(w, currentItem(w)!.id, 'later')).toThrow()
  resolveItem(w, currentItem(w)!.id, 'yes')
  expect(w.me.pendingOffer).toBeNull(); expect(w.status[w.me.playerId].practice).toContain('1B')
})
test('거부권 트레이드는 팀 미팅 앞', async () => {
  const w = newWorld(1); await gameDay(w)
  w.me.pendingTrade = { to: TEAMS.find(t => t.id !== w.me.teamId)!.id, swapped: 'nobody' }
  await openDay(w, D)
  expect(kinds(w)).toEqual(['trade'])
  expect(canPlay(w)).toBe(false)
  resolveItem(w, currentItem(w)!.id, 'no')
  expect(w.me.pendingTrade).toBeNull()
  expect(canPlay(w)).toBe(false)
  await openDay(w, D)
  expect(kinds(w)).toEqual(['trade', 'meeting', 'training', 'game'])
})
test('다른 곳에서 답하면 isDone, 다시 답하면 예외', async () => {
  const w = newWorld(1); await gameDay(w)
  w.me.pendingOffer = { kind: 'expand', position: '1B', reason: 'opportunity' }
  await openDay(w, D); resolveItem(w, currentItem(w)!.id, 'ok')
  const item = currentItem(w)!
  respondPosition(w, false)
  expect(isDone(w, item)).toBe(true)
  expect(() => resolveItem(w, item.id, 'yes')).toThrow()
})
test('연장 협상은 later 뒤 다음 날 다시 안 나오고, round가 오르면 다시 나온다', async () => {
  const w = newWorld(1)
  const talk = openTalk(w, 'extension', w.me.teamId, null)!
  await openDay(w, D)
  expect(currentItem(w)).toMatchObject({ kind: 'talk', title: '계약' })
  expect(() => resolveItem(w, currentItem(w)!.id, 'yes')).toThrow()
  await fullDay(w)
  await openDay(w, D); expect(kinds(w)).not.toContain('talk')
  await clear(w); await runDay(w, D); await clear(w); nextDay(w)
  talk.round++
  await openDay(w, D); expect(kinds(w)).toContain('talk')
})
test('FA: 서명 전에는 runDay 불가', async () => {
  const w = newWorld(1)
  w.players[w.me.playerId].bat = { contact: 99, power: 99, eye: 99, speed: 99, fielding: 99, arm: 99 }
  w.me.freeAgent = true
  const offers = openFreeAgency(w)
  expect(offers.length).toBeGreaterThan(0)
  for (const t of offers) t.deadlineDay = absDay(w) // 답변 기한 마지막 날
  await openDay(w, D)
  expect(kinds(w)).toEqual(offers.map(() => 'talk'))
  expect(() => resolveItem(w, currentItem(w)!.id, 'later')).toThrow()
  expect(canPlay(w)).toBe(false)
  await expect(runDay(w, D)).rejects.toThrow()
  signWith(w, offers[0].teamId)
  const day = w.dayIndex
  await meet(w) // 새 감독 면담 뒤 새 팀 기준 일정
  for (let i = currentItem(w); i && !canPlay(w); i = currentItem(w)) {
    if (i.kind === 'training') await chooseTraining(w, REST)
    else resolveItem(w, i.id, i.kind === 'position' ? 'no' : i.kind === 'chat' ? TOPICS[chatOf(w, i)!.topic].options(w, chatOf(w, i)!)[0].id : 'ok')
  }
  await runDay(w, D)
  expect(w.dayIndex).toBe(day + 1)
})
test('선택으로 FA가 되면 남은 아침 일정이 FA 제안으로 바뀐다', async () => {
  const w = newWorld(1)
  w.players[w.me.playerId].bat = { contact: 99, power: 99, eye: 99, speed: 99, fielding: 99, arm: 99 }
  w.me.choice = { kind: 'minorOptout' }
  await openDay(w, D)
  resolveItem(w, currentItem(w)!.id, 'yes')
  expect(w.me.freeAgent).toBe(true)
  expect(canPlay(w)).toBe(false)
  await openDay(w, D)
  expect(kinds(w).length).toBeGreaterThan(1)
  expect(kinds(w).slice(1)).toEqual([...Array(kinds(w).length - 2).fill('talk'), 'training']) // 기한 전이라 훈련도 한다
})
test('부상 중과 경기 없는 날에도 다음 날로 간다', async () => {
  const w = newWorld(1)
  w.status[w.me.playerId].injury = { name: '염좌', daysLeft: 5, spec: { name: '염좌', severity: 'minor', minDays: 3, maxDays: 7 } }
  const a = await openDay(w, D)
  expect(kinds(w)).toEqual(['notice']); expect(a.action).toEqual(REST)
  expect(a.items.find(i => i.from === 'medical')!.text).toContain('5일')
  const day = w.dayIndex
  await clear(w); await runDay(w, D); await clear(w); nextDay(w)
  expect(w.dayIndex).toBe(day + 1); expect(w.agenda).toBeUndefined()

  const o = newWorld(1)
  await toDay(o, b => !b.game && !b.injury)
  await openDay(o, D)
  expect(kinds(o)).toEqual(['training'])
  const d0 = o.dayIndex
  await clear(o); await runDay(o, D); await clear(o); nextDay(o)
  expect(o.dayIndex).toBe(d0 + 1)
})
test('우천이면 팀 미팅과 경기 항목이 없다', async () => {
  // 내 구단이 지붕 있는 구장이면 비가 오지 않으니, 비 오는 날이 있는 월드를 찾는다
  let w: World | undefined
  for (const seed of [7, 8, 9, 10, 11]) { const x = newWorld(seed); try { await toDay(x, b => !!b.game?.weather?.rain); w = x; break } catch { /* 다음 시드 */ } }
  if (!w) throw new Error('비 오는 날이 있는 월드가 없습니다')
  await openDay(w, D)
  expect(kinds(w)).not.toContain('meeting'); expect(kinds(w)).not.toContain('game')
})
test('저녁: 대사 이벤트가 항목이 되고, 모두 확인해야 nextDay', async () => {
  const w = newWorld(1)
  w.players[w.me.playerId].bat = { contact: 99, power: 99, eye: 99, speed: 99, fielding: 99, arm: 99 }
  for (let i = 0; i < 80; i++) {
    await openDay(w, D); await clear(w); await runDay(w, D)
    if (!canNextDay(w)) break
    nextDay(w)
  }
  expect(canNextDay(w)).toBe(false)
  expect(() => nextDay(w)).toThrow()
  await clear(w)
  expect(canNextDay(w)).toBe(true)
  nextDay(w); expect(w.agenda).toBeUndefined()
}, 60_000)
test('itemsFromEvents: 대사와 대답할 선택만 항목이 된다', () => {
  const w = newWorld(1)
  w.me.pendingTrade = { to: 'NYY', swapped: 'x' }; w.me.pendingConsent = { to: 'AA', reason: 'service' }; w.me.choice = { kind: 'outright' }
  w.agenda = { year: w.year, dayIndex: 0, stage: 'evening', planned: true, items: [], action: null, call: null, side: null, report: null }
  const items = itemsFromEvents(w, [
    { kind: 'news', text: '소식' }, { kind: 'npc', text: '타순' },
    { kind: 'news', text: '기사', from: 'media' },
    { kind: 'consent', text: '이적을 추진합니다', from: 'front', veto: true },
    { kind: 'consent', text: '트레이드 얘기지만 마이너행을 요청합니다', from: 'front' },
    { kind: 'consent', text: '아웃라이트를 거부할 수 있습니다' },
    { kind: 'positionOffer', text: '권유', from: 'manager' },
  ])
  expect(items.map(i => [i.kind, i.title])).toEqual([['trade', '이적'], ['consent', '통보'], ['choice', '계약'], ['notice', '기용']])
  expect(new Set(items.map(i => i.id)).size).toBe(items.length)
})
test('부상 중 경기일: 감독은 한 번 묻고(미팅·경기 항목만 없다), 결과는 stepDay와 같다', async () => {
  const w = newWorld(1); await gameDay(w)
  w.status[w.me.playerId].injury = { name: '염좌', daysLeft: 5, spec: { name: '염좌', severity: 'minor', minDays: 3, maxDays: 7 } }
  const plain = JSON.parse(JSON.stringify(w)) as World
  let n = 0
  const d: Decisions = { ...D, async lineup(c) { n++; return D.lineup(c) } }
  const a = await openDay(w, d)
  expect(kinds(w)).toEqual(['notice']); expect(n).toBe(1)
  expect(a.call).not.toBeNull(); expect(a.side).not.toBeNull()
  await clear(w, d); await runDay(w, d)
  expect(n).toBe(1)
  await stepDay(plain, REST, D)
  expect(w.stats).toEqual(plain.stats); expect(w.status).toEqual(plain.status); expect(w.rngState).toBe(plain.rngState)
  expect(w.dayIndex).toBe(plain.dayIndex)
})
test('다음 날로 넘어간 뒤의 아침 일정은 새로 만들고, 저녁 일정은 남긴다', async () => {
  const w = newWorld(1)
  const old = await openDay(w, D)
  await stepDay(w, REST, D, { fast: true })
  const fresh = await openDay(w, D)
  expect(fresh).not.toBe(old); expect(fresh.dayIndex).toBe(w.dayIndex)
  await clear(w); await runDay(w, D)
  expect(await openDay(w, D)).toBe(fresh)
})
test('트레이드를 받으면 새 팀으로 팀 미팅을 만들고 감독은 한 번만 부른다', async () => {
  const w = newWorld(1); await gameDay(w)
  const to = TEAMS.find(t => t.id !== w.me.teamId)!.id
  const swapped = w.clubs[clubKey(to, w.me.level)].find(id => w.players[id].position === w.players[w.me.playerId].position && !w.status[id].injury)!
  w.me.pendingTrade = { to, swapped }
  let n = 0
  const d: Decisions = { ...D, async lineup(c) { n++; return D.lineup(c) } }
  await openDay(w, d)
  expect(n).toBe(0)
  resolveItem(w, currentItem(w)!.id, 'yes')
  expect(w.me.teamId).toBe(to)
  await meet(w, d); await openDay(w, d)
  expect(n).toBe(1)
  const b = dayBrief(w)
  expect(b.game && !b.game.weather?.rain).toBe(true)
  expect(w.agenda!.side!.teamId).toBe(to)
  expect(w.agenda!.items.find(i => i.kind === 'game')!.text).toContain(b.game!.opponent)
})
test('다른 곳에서 답한 선택 뒤에도 openDay가 나머지를 채운다', async () => {
  const w = newWorld(1); await gameDay(w)
  w.me.pendingConsent = { to: 'ROK', reason: 'service' }
  await openDay(w, D)
  expect(kinds(w)).toEqual(['consent'])
  respondConsent(w, false)
  await openDay(w, D)
  expect(kinds(w)).toEqual(['consent', 'meeting', 'training', 'game'])
  w.me.pendingConsent = { to: 'ROK', reason: 'service' }
  expect(currentItem(w)!.kind).toBe('meeting')
})
test('talk의 later는 지금 협상의 키를 남긴다', async () => {
  const w = newWorld(1)
  const talk = openTalk(w, 'extension', w.me.teamId, null)!
  await openDay(w, D)
  talk.round++
  resolveItem(w, currentItem(w)!.id, 'later')
  expect(w.me.seenTalks).toEqual([`${w.year}:${w.me.teamId}:extension:${talk.round}`])
})
test('마이너 계약 제안은 그렇게 알려 준다', async () => {
  const w = newWorld(1)
  const talk = openTalk(w, 'extension', w.me.teamId, null)!
  talk.terms = { ...talk.terms, minor: true }
  await openDay(w, D)
  expect(currentItem(w)!.text).toContain('마이너 계약')
})
test('부상으로 멈추면 부상 항목이 있는 저녁 일정이 생긴다', async () => {
  // 부상은 드물어서 나올 때까지 시드를 바꿔 가며 넘긴다
  let w = newWorld(1), stoppedFor = ''
  for (let seed = 1; seed <= 20 && stoppedFor !== 'injury'; seed++) {
    w = strongMe(newWorld(seed)) // 벤치에만 있으면 다칠 일이 없다
    addRisk(w, 20, 400)
    while (stoppedFor !== 'injury' && w.phase === 'season') {
      delete w.agenda
      const r = await fastAgenda(w, 'seasonEnd', D)
      stoppedFor = r.stoppedFor
      if (r.days === 0) break // FA 제안처럼 하루도 못 넘기고 멈추면 이 시드는 포기
    }
  }
  expect(stoppedFor).toBe('injury')
  expect(w.agenda).toMatchObject({ stage: 'evening', planned: true, year: w.year })
  expect(w.agenda!.items.some(i => i.from === 'medical')).toBe(true)
  // 일정의 날짜는 진행한 날이다(다음 날이 아니라)
  expect(w.agenda!.dayIndex).toBe(w.dayIndex - 1)
}, 180_000) // 혼자 25초. 전체 실행에서는 60초를 넘는다
test('그냥 끝나면 일정이 없다', async () => {
  const w = newWorld(1)
  expect(await fastAgenda(w, 'nextGame', D)).toMatchObject({ stoppedFor: 'done' })
  expect(w.agenda).toBeUndefined()
})
test('안 끝난 저녁 항목이 있으면 예외', async () => {
  const w = newWorld(1)
  await openDay(w, D); await clear(w); await runDay(w, D)
  w.agenda!.items.push({ id: 'notice:99', kind: 'notice', title: '부상', text: 'x', done: false })
  const before = JSON.stringify(w)
  await expect(fastAgenda(w, 'week', D)).rejects.toThrow('저녁')
  expect(JSON.stringify(w)).toBe(before)
})
test('아침 일정(훈련 선택 전)은 버리고 넘긴다', async () => {
  const w = newWorld(1)
  await openDay(w, D)
  const day = w.dayIndex
  const r = await fastAgenda(w, 'nextGame', D)
  expect(r.days).toBeGreaterThan(0); expect(w.dayIndex).toBe(day + r.days)
  expect(w.agenda).toBeUndefined()
})
test('runDay는 일정 항목이 되지 않은 이벤트를 돌려준다', async () => {
  const w = newWorld(1)
  w.status[w.me.playerId].injury = { name: '염좌', daysLeft: 1, spec: { name: '염좌', severity: 'minor', minDays: 1, maxDays: 7 } }
  await openDay(w, D); await clear(w)
  const day = w.dayIndex
  const events = await runDay(w, D)
  // 트레이너의 회복 통보는 말한 사람이 있어 일정 항목이 된다
  expect(events).not.toContainEqual(expect.objectContaining({ kind: 'recovered' }))
  expect(w.agenda!.items).toContainEqual(expect.objectContaining({ from: 'medical', text: '부상에서 회복했습니다' }))
  expect(events.every(e => !e.from && e.kind !== 'consent' && e.kind !== 'positionOffer')).toBe(true)
  expect(w.agenda!.dayIndex).toBe(day)
})
test('트레이드·마이너행 항목은 상대 선수와 목적지를 알려 준다', async () => {
  const w = newWorld(1)
  const to = TEAMS.find(t => t.id !== w.me.teamId)!.id
  const swapped = w.clubs[clubKey(to, w.me.level)][0]
  w.me.pendingTrade = { to, swapped }
  w.me.pendingConsent = { to: 'ROK', reason: 'service' }
  const a = await openDay(w, D)
  const name = w.players[swapped].name, dest = teamDisplayName(w.me.teamId, 'ROK')
  expect(a.items[0].text).toContain(name)
  expect(a.items[1].text).toContain(dest)
  const fromEvents = itemsFromEvents(w, [{ kind: 'consent', text: '이적을 추진합니다', from: 'front', veto: true }, { kind: 'consent', text: '마이너행을 요청합니다', from: 'front' }])
  expect(fromEvents[0].text).toContain(name)
  expect(fromEvents[1].text).toContain(dest)
})
test('웨이버 청구·아웃라이트는 프런트 통보로 일정에 오른다', () => {
  for (const rating of [99, 1]) {
    const w = newWorld(1), id = w.me.playerId
    moveMe(w, 'AAA') // 청구는 AAA끼리 맞바꾼다
    w.players[id].bat = { contact: rating, power: rating, eye: rating, speed: rating, fielding: rating, arm: rating }
    w.waivers.push({ id, teamId: w.me.teamId, sinceDay: 0 })
    const froms: (string | undefined)[] = []
    settleWaivers(w, (kind, _text, from) => { if (kind === 'trade' || kind === 'demotion') froms.push(from) }, { all: true })
    expect(froms).toEqual(['front'])
  }
})
test('나중에 한 계약 선택은 다음 날 다시 막지 않고, 다른 선택은 다시 나온다', async () => {
  const w = newWorld(1)
  w.me.choice = { kind: 'outright' }
  await openDay(w, D)
  expect(kinds(w)).toEqual(['choice'])
  await fullDay(w)
  await openDay(w, D)
  expect(kinds(w)).not.toContain('choice'); expect(w.agenda!.planned).toBe(true)
  expect(w.me.choice).toEqual({ kind: 'outright' })
  await fullDay(w)
  w.me.choice = { kind: 'minorFA' }
  await openDay(w, D)
  expect(kinds(w)).toContain('choice')
})
test('말에 트레이드가 들어 있어도 표시가 없으면 트레이드 항목이 아니다', () => {
  const w = newWorld(1)
  w.me.pendingTrade = { to: 'NYY', swapped: 'x' }
  w.agenda = { year: w.year, dayIndex: 0, stage: 'evening', planned: true, items: [], action: null, call: null, side: null, report: null }
  expect(itemsFromEvents(w, [{ kind: 'consent', text: '트레이드를 추진합니다', from: 'front' }])[0].kind).toBe('notice')
})
test('fastAgenda가 예외로 끝나면 아침 일정을 되돌린다', async () => {
  // 프런트 판단 전에 다른 일(면담·부상)로 먼저 멈추는 시드가 있어, 프런트 판단까지 가는 시드를 찾는다
  const d: Decisions = { ...D, async front() { throw new Error('front 실패') } }
  for (const seed of [12, 13, 14, 15, 16, 17]) {
    const w = newWorld(seed)
    addRisk(w, 0, 400)   // 부상으로 먼저 멈추지 않게
    const a = await openDay(w, D)
    const err = await fastAgenda(w, 'seasonEnd', d).then(() => null, (e: Error) => e)
    if (!err) continue
    expect(err.message).toContain('front 실패')
    expect(w.agenda).toBe(a)
    return
  }
  throw new Error('어느 시드도 프런트 판단까지 가지 않았다')
}, 300_000)
test('일정 항목이 없는 이벤트로 멈추면 일정이 없다', async () => {
  // 올스타·시즌 끝으로 멈춘 날, 일정은 일정 항목이 될 알림(명단 발표·회복 등)이 있을 때만 생긴다. 멈춤 자체는 일정 항목이 아니다
  const w = newWorld(8)
  for (let i = 0; i < 40 && w.phase === 'season'; i++) {
    delete w.agenda
    const r = await fastAgenda(w, 'seasonEnd', D)
    if (r.stoppedFor !== 'allstar' && r.stoppedFor !== 'phase') continue
    expect(w.agenda === undefined).toBe(r.told.length === 0)
    return
  }
  throw new Error('올스타·시즌 끝으로 멈추지 않았다')
}, 300_000)
test('계약 화면에서 역제안한 뒤에는 협상의 지금 조건으로 보여 준다', async () => {
  const w = newWorld(1)
  const talk = openTalk(w, 'extension', w.me.teamId, null)!
  await openDay(w, D)
  const item = currentItem(w)!
  talk.terms = { ...talk.terms, salaryK: 123400, years: 9 }
  expect(item.text).not.toContain('12340')
  expect(liveText(w, item)).toContain('12340만 달러, 9년')
})

/** 대화를 남기고 그 이벤트로 저녁 일정을 만든다 */
function evening(...topics: TopicId[]) {
  const w = newWorld(1)
  const chats = topics.map(t => queueChat(w, t, `${t} 사실`))
  w.agenda = { year: w.year, dayIndex: 0, stage: 'evening', planned: true, items: [], action: null, call: null, side: null, report: null }
  w.agenda.items = itemsFromEvents(w, chats.map(c => ({ kind: 'chat', chat: c.id, from: c.role, text: c.facts })))
  return { w, chats }
}
test('chat 이벤트가 저녁 일정 항목이 된다', () => {
  const { w, chats } = evening('form.shortCold', 'media.interview')
  expect(w.agenda!.items).toMatchObject([
    { kind: 'chat', from: 'manager', title: '성적', text: 'form.shortCold 사실', ref: chats[0].id, done: false },
    { kind: 'chat', from: 'media', title: '인터뷰', ref: chats[1].id },
  ])
  expect(chatOf(w, w.agenda!.items[1])).toBe(chats[1])
})
test('선택지 id로 답하면 완료되고 효과가 난다', () => {
  const { w } = evening('usage.bench')
  const trust = npcOf(w, 'manager').trust
  const item = currentItem(w)!
  resolveItem(w, item.id, 'accept')
  expect(item.done).toBe(true); expect(w.me.chats).toEqual([])
  expect(npcOf(w, 'manager').trust).toBe(trust + 2)
})
test('앞의 마이너행에 동의하면 뒤의 대화는 끝난 것이 된다', () => {
  const { w } = evening('usage.bench')
  w.me.level = 'MLB'; w.me.pendingConsent = { to: 'AAA' } as never
  w.agenda!.items.unshift({ id: 'consent:9', kind: 'consent', title: '통보', text: '', done: false })
  resolveItem(w, 'consent:9', 'yes')
  const chat = w.agenda!.items[1]
  expect(w.me.level).toBe('AAA')
  expect([isDone(w, chat), chatOf(w, chat), currentItem(w)]).toEqual([true, undefined, null])
  expect(canNextDay(w)).toBe(true)
})
test('모르는 선택지는 예외, 상태 불변', () => {
  const { w } = evening('usage.bench')
  const before = JSON.stringify(w)
  for (const bad of ['ok', 'yes', 'more']) expect(() => resolveItem(w, currentItem(w)!.id, bad)).toThrow('할 수 없는 대답')
  expect(JSON.stringify(w)).toBe(before)
})
test('다른 곳에서 답이 사라지면 isDone', () => {
  const { w } = evening('usage.bench')
  const item = currentItem(w)!
  w.me.chats = []
  expect(isDone(w, item)).toBe(true); expect(currentItem(w)).toBeNull()
  expect(() => resolveItem(w, item.id, 'accept')).toThrow()
  delete w.me.chats
  expect(isDone(w, item)).toBe(true)
})
test('모든 저녁 항목을 끝내야 nextDay', () => {
  const { w } = evening('usage.bench', 'media.interview')
  expect(() => nextDay(w)).toThrow()
  resolveItem(w, currentItem(w)!.id, 'accept')
  expect(canNextDay(w)).toBe(false)
  resolveItem(w, currentItem(w)!.id, 'quiet')
  nextDay(w); expect(w.agenda).toBeUndefined()
})
test('chat 항목이 있는 저녁 일정을 저장하고 불러와도 대화가 그대로이고 한 번만 적용된다', () => {
  const { w, chats } = evening('usage.bench')
  const r = fromJson(toJson(w))
  if (!r.ok) throw new Error(r.reason)
  const l = r.world
  expect(l.agenda).toEqual(w.agenda); expect(l.me.chats).toEqual(chats)
  const trust = npcOf(l, 'manager').trust, item = currentItem(l)!
  resolveItem(l, item.id, 'accept')
  expect(() => resolveItem(l, item.id, 'accept')).toThrow()
  expect(npcOf(l, 'manager').trust).toBe(trust + 2)
})
test('fastAgenda: 기용에서 멈추면 chat 항목이 있는 저녁 일정, 성적 등은 자동 처리', async () => {
  let w = newWorld(1), stoppedFor = ''
  const auto = () => w.news.some(n => /^(감독 성적|코치 코칭|기자 (인터뷰|논란)): /.test(n.text))
  for (let seed = 1; seed <= 20 && !(stoppedFor === 'usage' && auto()); seed++) {
    w = newWorld(seed); stoppedFor = ''
    while (!(stoppedFor === 'usage' && auto()) && w.phase === 'season') {
      delete w.agenda; delete w.me.chats // 지난 일정의 대화(통보 등)는 대답한 것으로 친다
      const r = await fastAgenda(w, 'seasonEnd', D)
      stoppedFor = r.stoppedFor
      if (r.days === 0 && stoppedFor !== 'usage') break // 첫날 감독 면담으로 멈춘 것은 대답한 셈 치고 잇는다
    }
  }
  expect(stoppedFor).toBe('usage'); expect(auto()).toBe(true)
  const items = w.agenda!.items.filter(i => i.kind === 'chat')
  expect(items.length).toBeGreaterThan(0)
  // 남은 대화는 모두 일정에 올랐고, 가벼운 것은 남지 않는다
  expect(w.me.chats!.map(c => c.id)).toEqual(items.map(i => i.ref))
  expect(w.me.chats!.every(c => !TOPICS[c.topic].light)).toBe(true)
}, 60_000)

test('더블헤더: 경기 항목이 두 개이고 두 경기 모두 치른다', async () => {
  const w = newWorld(1); await gameDay(w)
  const { g } = todaysGame(w)!
  ;(w.makeups[w.dayIndex] ??= []).push({ ...g, from: 0 })
  await openDay(w, D)
  const games = () => w.agenda!.items.filter(i => i.kind === 'game')
  expect(games().map(i => i.title)).toEqual(['경기 1', '경기 2'])
  // 1차전만 치르고 멈춘다: 2차전 항목이 남고, 기록에는 1차전만 있고, 그 사이에는 요청·넘기기를 막는다
  await clear(w); await runDay(w, D)
  expect(w.agenda!.stage).toBe('between'); expect(w.midday).toBeDefined()
  expect(games().map(i => !!i.done)).toEqual([true, false])
  expect(w.agenda!.report!.myGame).not.toBeNull(); expect(w.agenda!.report!.myGame2).toBeUndefined()
  expect(asksFor(w, 'manager').every(a => a.why)).toBe(true)
  await expect(fastAgenda(w, 'nextGame', D)).rejects.toThrow()
  // 저장했다 불러와도 2차전부터 이어 치른다
  const r = fromJson(toJson(w)); if (!r.ok) throw new Error('load')
  const l = r.world
  await clear(l); expect(canPlay(l)).toBe(true); await runDay(l, D)
  expect(l.agenda!.stage).toBe('evening'); expect(l.midday).toBeUndefined()
  expect(l.agenda!.items.filter(i => i.kind === 'game').every(i => i.done)).toBe(true)
  expect(l.agenda!.report!.myGame).toEqual(w.agenda!.report!.myGame); expect(l.agenda!.report!.myGame2).toBeDefined()
  expect(l.dayIndex).toBe(w.dayIndex + 1)
})

test('더블헤더: 1차전 뒤에 알림이 생겨도 확인하고 2차전을 치를 수 있다', async () => {
  const w = newWorld(1); await gameDay(w)
  const { g } = todaysGame(w)!
  ;(w.makeups[w.dayIndex] ??= []).push({ ...g, from: 0 })
  await openDay(w, D)
  await clear(w)
  w.agenda!.told = [{ kind: 'injury', text: '1차전 도중 몸에 이상이 생겼습니다', from: 'medical' }]
  await runDay(w, D)
  expect(w.agenda!.stage).toBe('between')
  await clear(w)
  expect(canPlay(w)).toBe(true)
  await runDay(w, D)
  expect(w.agenda!.stage).toBe('evening')
})

test('답한 대화는 끝난 뒤에도 그때의 대화와 고른 답을 남긴다', async () => {
  const w = newWorld(1); await gameDay(w)
  await openDay(w, D)
  const chat = queueChat(w, 'media.interview', '오늘 경기에서 크게 활약했습니다.', { good: 1 })
  w.agenda!.items.unshift({ id: 'chat:x', kind: 'chat', title: chat.title, text: chat.facts, done: false, ref: chat.id })
  const picked = TOPICS[chat.topic].options(w, chat)[0].id
  resolveItem(w, 'chat:x', picked)
  const item = w.agenda!.items[0]
  expect(item.answered).toMatchObject({ picked, chat: { topic: 'media.interview' } })
  expect(item.answered!.options!.map(o => o.id)).toContain(picked)
})

test('더블헤더: 면담에서 두 경기의 출전을 알려 주고, 말한 대로 나간다', async () => {
  for (const [seed, patch] of [[1, {}], [2, {}], [3, {}], [1, pitcherInput], [2, pitcherInput]] as const) {
    const w = strongMe(newWorld(seed, patch)); await gameDay(w)
    const { g } = todaysGame(w)!
    ;(w.makeups[w.dayIndex] ??= []).push({ ...g, from: 0 })
    await openDay(w, D)
    const meeting = w.agenda!.items.find(i => i.kind === 'meeting')!.text
    const [first, second] = [/1차전: (.+)/, /2차전: (.+)/].map(r => meeting.match(r)?.[1])
    await clear(w); await runDay(w, D); await clear(w); await runDay(w, D)
    const told = (r: NonNullable<typeof w.agenda>['report'], n: 1 | 2) => {
      const x = n === 1 ? r!.myGame! : r!.myGame2!
      return x.slot ? `${x.slot}번 ${POSITION_KO[x.pos as 'SS']}로 나갑니다.` : x.role === 'SP' ? '선발로 나갑니다.' : '벤치에서 대기합니다.'
    }
    expect([first, second]).toEqual([told(w.agenda!.report, 1), told(w.agenda!.report, 2)])
  }
})
