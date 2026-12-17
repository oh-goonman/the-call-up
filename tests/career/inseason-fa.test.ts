import { TOPICS } from '../../src/career/chat'
import { describe, expect, it } from 'vitest'
import { chooseTraining, openDay, resolveItem, runDay } from '../../src/career/agenda'
import { fastForward, stepDay, todaysGame } from '../../src/career/career'
import { respondChoice } from '../../src/career/choices'
import { settleContracts } from '../../src/career/contracts'
import { ruleDecisions } from '../../src/career/decisions'
import { absDay } from '../../src/career/form'
import { mustDecide, openFreeAgency, rejectTalk, requestExtension, signWith } from '../../src/career/my-contract'
import { moveMe } from '../../src/career/offseason'
import { addToForty, removeFromForty, rosterProblems, swapPlayers } from '../../src/career/roster'
import { MINOR_OFFERS, MINOR_LEVEL_SALARY_K, MINOR_SALARY_K, MIN_SALARY_K, SERVICE_DAYS_PER_YEAR } from '../../src/career/rules'
import { validateAction } from '../../src/career/training'
import { settleWaivers } from '../../src/career/waivers'
import { clubKey, clubOf, type Contract, type World } from '../../src/career/world'
import { newWorld, nextWeek } from './fixtures'

const rate = (w: World, id: string, v: number) => {
  const p = w.players[id]
  for (const r of [p.bat, p.pitch ?? {}] as Record<string, number>[]) for (const k of Object.keys(r)) r[k] = v
}
const inForty = (w: World) => Object.values(w.forty).some(f => f.includes(w.me.playerId))
const faTalks = (w: World) => w.me.talks.filter(t => t.kind === 'fa' && (t.state === 'open' || t.state === 'final'))

/** AAA의 40인 밖 선수(아웃라이트된 상태와 같다). */
function setup(rating = 70, years = 4) {
  const w = newWorld(), id = w.me.playerId
  rate(w, id, rating)
  moveMe(w, 'AAA')
  removeFromForty(w, w.me.teamId, id)
  w.status[id].mlbDays = years * SERVICE_DAYS_PER_YEAR
  w.status[id].contract = { salaryK: 2000, yearsLeft: 3 }
  const c = () => w.status[id].contract
  return { w, id, c }
}
function refused(rating = 70) {
  const s = setup(rating)
  s.w.me.choice = { kind: 'outright' }
  respondChoice(s.w, true)
  return s
}
/** 모든 MLB 선수를 올려 MLB 제안이 없게 한다. */
const noMlbRoom = (w: World) => {
  for (const [k, ids] of Object.entries(w.clubs)) if (k.endsWith(':MLB')) for (const x of ids) rate(w, x, 90)
}
function outright(years: number, already = false) {
  const s = setup(20, years)
  s.w.status[s.id].outrighted = already
  s.w.waivers.push({ id: s.id, teamId: s.w.me.teamId, sinceDay: 0 })
  const kinds: string[] = []
  settleWaivers(s.w, k => kinds.push(k), { all: true })
  return { ...s, kinds }
}

describe('outright 거부', () => {
  it('서비스 3년 outright면 선택지, 2년 첫 outright는 없음', () => {
    const a = outright(3)
    expect(a.w.me.choice).toEqual({ kind: 'outright' }); expect(a.kinds).toContain('consent')
    const b = outright(2)
    expect(b.w.me.choice).toBeNull(); expect(b.kinds).not.toContain('consent')
    expect(outright(2, true).w.me.choice).toEqual({ kind: 'outright' })
  })
  it('거부하면 FA, fastForward는 offer로 멈춤', async () => {
    const { w, c } = refused()
    expect(w.me.freeAgent).toBe(true)
    expect(c()).toEqual({ salaryK: 2000, yearsLeft: 1 })
    expect(faTalks(w).length).toBeGreaterThan(0)
    expect(faTalks(w).every(t => t.deadlineWeek === null && !t.terms.minor)).toBe(true)
    expect(await fastForward(w, 'seasonEnd', ruleDecisions)).toEqual({ days: 0, stoppedFor: 'offer', events: [] })
    expect(w.dayIndex).toBe(0)
    expect(requestExtension(w).ok).toBe(false)
  })
  it('MLB 제안 서명하면 새 팀, 다음 날 진행 가능, rosterProblems 불변', async () => {
    const { w, c } = refused()
    const talk = faTalks(w).find(t => t.teamId !== w.me.teamId)!
    expect(rosterProblems(w)).toEqual([])
    signWith(w, talk.teamId)
    expect(w.me.teamId).toBe(talk.teamId); expect(w.me.freeAgent).toBe(false)
    expect(c()!.salaryK).toBe(talk.terms.salaryK); expect(inForty(w)).toBe(true)
    expect(rosterProblems(w)).toEqual([])
    await stepDay(w, { kind: 'rest' }, ruleDecisions)
    expect(w.dayIndex).toBe(1)
  })
  it('제안을 모두 거절해도 다시 열리고 은퇴하지 않는다', async () => {
    const { w } = refused()
    for (const t of faTalks(w)) rejectTalk(w, t.teamId)
    const r = await stepDay(w, { kind: 'rest' }, ruleDecisions)
    expect(r.events.map(e => e.kind)).toEqual(['offer'])
    expect(faTalks(w).length).toBeGreaterThan(0)
    expect(w.me.retired).toBe(false); expect(w.dayIndex).toBe(0)
  })
})

describe('답변 기한 2일', () => {
  it('이틀은 소속팀 없이 하루가 흐르고, 셋째 날에는 답해야 한다', async () => {
    const { w, id } = refused()
    expect(faTalks(w).every(t => t.deadlineDay === absDay(w) + 2)).toBe(true)
    expect(todaysGame(w)).toBeNull()
    expect(validateAction(w, { kind: 'allround' })).toBeNull()
    const games = () => w.stats[id]?.g ?? 0, before = games()
    for (const day of [1, 2]) {
      expect(mustDecide(w)).toBe(false)
      const r = await stepDay(w, { kind: 'rest' }, ruleDecisions)
      expect(w.dayIndex).toBe(day)
      expect(r.report!.games).toBeGreaterThan(0)
      expect(r.report!.myGame).toBeNull()
    }
    expect(games()).toBe(before)
    expect(w.me.log ?? []).toEqual([])
    expect(w.me.freeAgent).toBe(true)
    expect(mustDecide(w)).toBe(true)
    await expect(stepDay(w, { kind: 'rest' }, ruleDecisions)).rejects.toThrow('FA')
  })
  it('일정: 기한 전에는 나중에와 훈련이 있고, 마지막 날에는 제안만', async () => {
    const { w } = refused()
    let a = await openDay(w, ruleDecisions)
    const n = faTalks(w).length
    expect(a.items.map(i => i.kind)).toEqual([...Array(n).fill('talk'), 'training'])
    for (const i of a.items.slice(0, n)) resolveItem(w, i.id, 'later')
    await chooseTraining(w, { kind: 'rest' })
    await runDay(w, ruleDecisions)
    expect(w.dayIndex).toBe(1)
    delete w.agenda
    a = await openDay(w, ruleDecisions)
    expect(a.items.map(i => i.kind)).toEqual(['training']) // 이미 본 제안은 계약 줄에만
    await chooseTraining(w, { kind: 'rest' })
    await runDay(w, ruleDecisions)
    delete w.agenda
    a = await openDay(w, ruleDecisions)
    expect(a.items.map(i => i.kind)).toEqual(Array(n).fill('talk'))
    expect(() => resolveItem(w, a.items[0].id, 'later')).toThrow()
  })
  it('기한 안에 서명하면 그날 일정을 새 팀 기준으로 다시 만든다', async () => {
    const { w } = refused()
    await openDay(w, ruleDecisions)
    signWith(w, faTalks(w)[0].teamId)
    expect(w.agenda).toBeUndefined()
    // 새 구단이라 감독 면담이 먼저다
    for (let a = await openDay(w, ruleDecisions); !a.planned; a = await openDay(w, ruleDecisions))
      for (const i of a.items.filter(x => !x.done)) { const c = w.me.chats!.find(x => x.id === i.ref); resolveItem(w, i.id, c ? TOPICS[c.topic].options(w, c)[0].id : 'ok') }
    expect(w.agenda!.items.some(i => i.kind === 'game')).toBe(true)
  })
  it('기한이 없는 옛 저장의 제안은 바로 답해야 한다', () => {
    const { w } = refused()
    for (const t of faTalks(w)) delete t.deadlineDay
    expect(mustDecide(w)).toBe(true)
  })
})

describe('마이너 계약 FA', () => {
  it('MLB 제안이 없으면 마이너 제안, 서명하면 AAA·40인 밖·minor 계약', async () => {
    for (const from of ['AAA', 'MLB'] as const) {
      const s = setup(43), { w, c } = s
      noMlbRoom(w)
      if (from === 'MLB') moveMe(w, 'MLB')
      w.me.choice = { kind: 'outright' }
      if (from === 'MLB') { w.me.freeAgent = true; openFreeAgency(w) } else respondChoice(w, true)
      const offers = faTalks(w)
      expect(offers).toHaveLength(MINOR_OFFERS)
      expect(offers.every(t => t.state === 'final' && t.terms.minor && t.terms.salaryK === MINOR_LEVEL_SALARY_K.AAA && [1, 2].includes(t.terms.years))).toBe(true)
      const team = offers.find(t => t.teamId !== w.me.teamId)!.teamId
      signWith(w, team)
      expect(w.me.teamId).toBe(team); expect(w.me.level).toBe('AAA'); expect(clubOf(w, s.id)).toBe(clubKey(team, 'AAA'))
      expect(inForty(w)).toBe(false)
      expect(c()).toEqual({ salaryK: MINOR_LEVEL_SALARY_K.AAA, yearsLeft: offers.find(t => t.teamId === team)!.terms.years, minor: true })
      expect(rosterProblems(w)).toEqual([])
    }
  })
  it('제안이 하나도 없으면 은퇴', async () => {
    const { w } = refused(20)
    expect(faTalks(w)).toEqual([])
    const r = await stepDay(w, { kind: 'rest' }, ruleDecisions)
    expect(r.events.map(e => e.kind)).toEqual(['retired'])
    expect(w.me.retired).toBe(true); expect(w.me.freeAgent).toBe(false)
    const old = setup(43)
    noMlbRoom(old.w); old.w.players[old.id].age = 37
    old.w.me.choice = { kind: 'outright' }; respondChoice(old.w, true)
    expect(faTalks(old.w)).toEqual([])
    expect((await fastForward(old.w, 'week', ruleDecisions)).stoppedFor).toBe('retired')
  })
  it('승격하면 마이너 계약이 최저 연봉 계약으로', () => {
    const { w, c } = setup()
    w.status[w.me.playerId].contract = { salaryK: MINOR_SALARY_K, yearsLeft: 1, minor: true }
    moveMe(w, 'MLB')
    expect(c()).toEqual({ salaryK: MIN_SALARY_K, yearsLeft: 1 })
  })
  it('비시즌에는 마이너 제안도 마지막에 고른다', async () => {
    const { w, c } = setup(43)
    noMlbRoom(w)
    w.phase = 'offseason'; w.offseasonWeek = 19; w.me.freeAgent = true
    await nextWeek(w, ruleDecisions)
    expect(w.me.retired).toBe(false); expect(w.phase).toBe('season')
    expect(c()!.minor).toBe(true)
  })
})

describe('판정 사항', () => {
  it('시즌 중 FA 계약은 seasonContract를 비워 새 계약이 올해 지급된다', () => {
    const s = setup()
    s.w.me.seasonContract = { salaryK: 9999, yearsLeft: 1 }
    s.w.me.choice = { kind: 'outright' }; respondChoice(s.w, true)
    signWith(s.w, faTalks(s.w)[0].teamId)
    expect(s.w.me.seasonContract).toBeNull()
  })
  it('MLB로 돌아오면 답하지 않은 outright 선택은 사라진다', () => {
    const { w, c } = setup()
    w.me.choice = { kind: 'outright' }
    moveMe(w, 'MLB')
    expect(w.me.choice).toBeNull()
    respondChoice(w, true)
    expect(w.me.freeAgent).toBe(false); expect(c()).toEqual({ salaryK: 2000, yearsLeft: 3 })
  })
  it('FA가 되면 보류된 트레이드가 사라진다', () => {
    for (const run of [
      (w: World) => { w.me.choice = { kind: 'outright' }; respondChoice(w, true) },
      (w: World) => { w.me.choice = { kind: 'optout' }; respondChoice(w, true) },
      (w: World) => { w.status[w.me.playerId].contract!.yearsLeft = 1; w.status[w.me.playerId].mlbDays = 6 * SERVICE_DAYS_PER_YEAR; settleContracts(w) },
    ]) {
      const { w } = setup()
      w.me.pendingTrade = { to: 'x', swapped: 'y' }
      run(w)
      expect(w.me.freeAgent).toBe(true); expect(w.me.pendingTrade).toBeNull()
    }
  })
  it('비시즌 이적은 teamSince가 다음 해, 시즌 중은 올해', () => {
    for (const [phase, plus] of [['season', 0], ['offseason', 1]] as const) {
      const { w, id } = setup()
      w.phase = phase
      const other = Object.keys(w.forty).find(t => t !== w.me.teamId)!
      const mate = w.clubs[clubKey(other, 'AAA')].find(x => w.players[x].position === 'SS')!
      swapPlayers(w, id, mate)
      expect(w.me.teamSince).toBe(w.year + plus)
    }
  })
  it('옵션 행사는 거부권·강등 거부를 유지한다', () => {
    const flags = { noTrade: true, noDemotion: true }
    for (const by of ['club', 'player', 'mutual'] as const) {
      const { w, id, c } = setup()
      addToForty(w, w.me.teamId, id)
      w.status[id].contract = { salaryK: 1000, yearsLeft: 1, option: { by, salaryK: MIN_SALARY_K }, ...flags } as Contract
      w.phase = 'offseason'; w.offseasonWeek = 1
      settleContracts(w)
      respondChoice(w, true)
      expect(c()).toStrictEqual({ salaryK: MIN_SALARY_K, yearsLeft: 1, ...flags })
    }
  })
})
