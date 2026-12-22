import { describe, expect, it } from 'vitest'
import { answerChat, queueChat } from '../../src/career/chat'
import { frontTradeAllowed } from '../../src/career/offseason'
import { weeklyTrust } from '../../src/career/perf'
import { dateOfDay } from '../../src/career/schedule'
import { runTrades, tradeMe } from '../../src/career/trade'
import { clubKey, type World } from '../../src/career/world'
import { TEAMS } from '../../src/data/teams'
import { npcOf } from '../../src/npc/state'
import { newWorld, playedLog } from './fixtures'
import { FRONT_PROSPECT } from '../../src/career/front-prospect'
import { FRONT_MOVE } from '../../src/career/front-move'
for (const p of Object.values(FRONT_MOVE)) Object.assign(p, { swap: 1, dfa: 1, games: 1, mlb: 1, idle: 1, promote: 0, patience: 0, protect: 0 }) // 프런트 성향과 무관한 시험
for (const p of Object.values(FRONT_PROSPECT)) Object.assign(p, { prospect: 1, protect: 0, lean: 0 })

const trust = (w: World) => npcOf(w, 'manager').trust
/** 지난 시즌 점수만 있는 선수(올 시즌 기록 없음) */
const scored = (score: number) => { const w = newWorld(1); w.prev = { [w.me.playerId]: score }; return w }

describe('감독 신뢰', () => {
  it('부진하면 주마다 내려가 성적에 맞는 값에 다가간다', () => {
    const w = scored(-2); npcOf(w, 'manager').trust = 65
    weeklyTrust(w); expect(trust(w)).toBe(60)
    for (let i = 0; i < 30; i++) weeklyTrust(w)
    expect(trust(w)).toBeCloseTo(30, 0)
  })
  it('잘하면 올라가고, 기록이 없으면 그대로', () => {
    const good = scored(2); weeklyTrust(good); expect(trust(good)).toBeGreaterThan(50)
    const none = newWorld(1); npcOf(none, 'manager').trust = 65; weeklyTrust(none); expect(trust(none)).toBe(65)
  })
  it('대답으로는 성적이 말하는 값 + 5를 넘지 못하고, 깎이는 대답은 그대로 깎인다', () => {
    const w = scored(-2); npcOf(w, 'manager').trust = 34
    answerChat(w, queueChat(w, 'usage.bench', '사실').id, 'accept')
    expect(trust(w)).toBe(35) // 30 + 5
    npcOf(w, 'manager').trust = 60
    answerChat(w, queueChat(w, 'usage.bench', '사실').id, 'accept')
    expect(trust(w)).toBe(60) // 이미 넘었으면 그대로
    answerChat(w, queueChat(w, 'meet.team', '사실', { plan: 'convert' }).id, 'stay')
    expect(trust(w)).toBe(57)
  })
})

const day = (month: number, dom: number) => { for (let i = 0; i < 400; i++) { const d = dateOfDay(i); if (d.month === month && d.dom === dom) return i } throw new Error('no day') }
const record = (w: World, t: string, wins: number, losses: number) => { Object.assign(w.standings[clubKey(t, 'MLB')], { w: wins, l: losses }) }
const count = (w: World) => Array.from({ length: 1000 }, () => frontTradeAllowed(w)).filter(Boolean).length
/** 작년에 팀에 왔고 경기를 채운 선수 */
const settled = (w = newWorld(1)) => { playedLog(w, 20); w.me.teamSince = w.year - 1; return w }

describe('구단이 먼저 하는 트레이드', () => {
  it('까닭이 없으면 하지 않는다', () => expect(count(settled())).toBe(0))
  it('성적이 기대 이하면 한다', () => expect(count(settled(scored(-2)))).toBe(1000))
  it('약팀의 계약 마지막 해면 한다', () => {
    const w = settled()
    record(w, w.me.teamId, 30, 50); w.status[w.me.playerId].contract = { salaryK: 800, yearsLeft: 1 }
    expect(count(w)).toBe(1000)
    w.status[w.me.playerId].contract!.yearsLeft = 2
    expect(count(w)).toBe(0)
  })
  it('팀에 온 해에는 아주 드물게', () => {
    const w = settled(scored(-2)); w.me.teamSince = w.year
    const n = count(w)
    expect(n).toBeGreaterThan(20); expect(n).toBeLessThan(90)
  })
})

/** 내 선수와 같은 값의 상대가 Y에만 있게 만든다 */
function swapWorld() {
  const w = newWorld(1); w.dayIndex = day(6, 15)
  const mine = w.me.teamId, y = mine === 'BOS' ? 'NYY' : 'BOS', me = w.me.playerId
  for (const t of TEAMS) record(w, t.id, 70, 30)
  const b = w.clubs[clubKey(y, w.me.level)].find(id => w.players[id].position !== 'P')!
  w.players[b].position = w.players[me].position
  w.players[b].bat = structuredClone(w.players[me].bat); w.players[b].age = w.players[me].age
  const hurt = { name: 'x', daysLeft: 999, spec: { name: 'x', severity: 'minor' as const, minDays: 1, maxDays: 999 } }
  for (const id of Object.values(w.clubs).flat()) if (id !== me && id !== b) w.status[id].injury = hurt
  return { w, mine, y, b }
}

describe('트레이드 복귀', () => {
  it('보낸 팀은 1년 동안 트레이드로 데려오지 않는다', () => {
    const { w, mine, y, b } = swapWorld()
    expect(tradeMe(w)).toMatchObject({ to: y, swapped: b })
    expect(tradeMe(w)).toBeNull()
    expect(runTrades(w)).toEqual([])
    w.year++
    expect(tradeMe(w)).toMatchObject({ to: mine, swapped: b })
  })
})

test('프런트 신뢰도 성적을 따라가되 한 번에 2까지만 움직인다. 성적이 없으면 그대로', () => {
  const w = scored(2), front = () => npcOf(w, 'front').trust
  npcOf(w, 'front').trust = 40
  weeklyTrust(w); expect(front()).toBe(42)
  for (let i = 0; i < 40; i++) weeklyTrust(w)
  expect(front()).toBeGreaterThan(60)
  const none = newWorld(1); npcOf(none, 'front').trust = 65; weeklyTrust(none); expect(npcOf(none, 'front').trust).toBe(65)
})
