import { describe, expect, it } from 'vitest'
import { TEAMS } from '../../src/data/teams'
import { stepDay } from '../../src/career/career'
import { ruleDecisions } from '../../src/career/decisions'
import { seedPostseason } from '../../src/career/postseason'
import { applyFront, requestRetire } from '../../src/career/offseason'
import { addToForty, canSendDown, rosterProblems, swapPlayers } from '../../src/career/roster'
import { NEG_TRUST_VETO, SERVICE_DAYS_PER_YEAR } from '../../src/career/rules'
import { dateOfDay } from '../../src/career/schedule'
import { canTradeMe, hasVeto, respondTrade, tradeMe } from '../../src/career/trade'
import { clubKey, type World } from '../../src/career/world'
import { npcOf } from '../../src/npc/state'
import { fromJson, toJson } from '../../src/save'
import { newWorld } from './fixtures'

const dayOf = (month: number, dom: number) => { let i = 0; while (dateOfDay(i).month !== month || dateOfDay(i).dom !== dom) i++; return i }
const setAll = (w: World, id: string, v: number) => {
  const p = w.players[id]
  for (const r of [p.bat, p.pitch ?? {}] as Record<string, number>[]) for (const k of Object.keys(r)) r[k] = v
}
const contract = { salaryK: 1000, yearsLeft: 3 }

/** trade.test.ts의 meWorld와 같은 구도: 내 선수와 다른 구단 Y의 한 명만 맞교환 가능. 거부권 조항 있음. */
function vetoWorld() {
  const w = newWorld(); w.dayIndex = dayOf(6, 15)
  const mine = w.me.teamId, y = mine === 'BOS' ? 'NYY' : 'BOS', lv = w.me.level, me = w.me.playerId
  for (const t of TEAMS) w.standings[clubKey(t.id, 'MLB')] = { w: 70, l: 30, rs: 0, ra: 0 }
  w.standings[clubKey(mine, 'MLB')] = { w: 30, l: 70, rs: 0, ra: 0 }
  const b = w.clubs[clubKey(y, lv)].find(id => w.players[id].position !== 'P')!
  w.players[b].position = w.players[me].position
  setAll(w, b, 50); setAll(w, me, 54); w.players[me].age = 34; w.players[b].age = 20
  w.status[me].contract = { ...contract, noTrade: true }
  return { w, mine, y, lv, me, b }
}
const held = () => { const s = vetoWorld(); tradeMe(s.w); return s }

describe('트레이드 거부권', () => {
  it('거부권 있으면 트레이드가 보류되고 팀은 그대로', () => {
    const { w, mine, y, b } = vetoWorld(), clubs = JSON.stringify(w.clubs)
    const notes: [string, string][] = []
    let veto: unknown
    applyFront(w, 'trade', '대사', (k, t, _f, v) => { notes.push([k, t]); veto = v })
    expect(veto).toBe(true)
    expect(w.me.teamId).toBe(mine); expect(JSON.stringify(w.clubs)).toBe(clubs)
    expect(w.me.pendingTrade).toMatchObject({ to: y, swapped: b })   // why(근거 문단)는 따로 시험한다
    expect(notes).toHaveLength(1); expect(notes[0][0]).toBe('consent'); expect(notes[0][1]).toContain('거부권')
    expect(canTradeMe(w)).toBe(false)
    applyFront(w, 'trade', '대사', (k, t) => notes.push([k, t]))
    expect(notes).toHaveLength(1)
  })
  it('tradeMe는 보류면 pending 표시를 돌려준다, 저장에도 남는다', () => {
    const { w, y, b } = vetoWorld()
    expect(tradeMe(w)).toEqual({ to: y, swapped: b, pending: true })
    const r = fromJson(toJson(w))
    expect(r.ok && [r.world.me.teamSince, r.world.me.pendingTrade]).toEqual([w.year, { to: y, swapped: b }])
  })
  it('수락하면 이동하고 teamSince 갱신', () => {
    const { w, y } = held()
    w.year = 2030; w.me.pendingConsent = { to: 'A', reason: 'clause' }
    expect(respondTrade(w, true)).toBe(true)
    expect([w.me.teamId, w.me.teamSince, w.me.pendingTrade, w.me.pendingConsent]).toEqual([y, 2030, null, null])
    expect(rosterProblems(w)).toEqual([])
  })
  it('거절하면 신뢰 -3', () => {
    const { w, mine } = held()
    const t0 = npcOf(w, 'front').trust
    expect(respondTrade(w, false)).toBe(false)
    expect(NEG_TRUST_VETO).toBe(-3)
    expect(npcOf(w, 'front').trust).toBe(t0 - 3)
    expect([w.me.teamId, w.me.pendingTrade]).toEqual([mine, null])
  })
  const stale: [string, (s: ReturnType<typeof held>) => void][] = [
    ['상대 부상', ({ w, b }) => { w.status[b].injury = { name: 'x', daysLeft: 9 } as never }],
    ['상대 IL', ({ w, b }) => { w.status[b].il = { sinceDay: 0, minDays: 20, long: false } }],
    ['상대 웨이버', ({ w, b, y }) => { w.waivers.push({ id: b, teamId: y, sinceDay: 0 }) }],
    ['상대 이적', ({ w, b, y, lv }) => {
      const z = TEAMS.map(t => t.id).find(t => t !== y && t !== w.me.teamId)!
      const other = w.clubs[clubKey(z, lv)].find(id => w.players[id].position !== 'P')!
      swapPlayers(w, b, other, true)
    }],
    ['상대 레벨 이동', ({ w, b, y, lv }) => {
      const from = w.clubs[clubKey(y, lv)]; from.splice(from.indexOf(b), 1)
      w.clubs[clubKey(y, lv === 'AAA' ? 'AA' : 'AAA')].push(b)
    }],
    ['상대 소멸', ({ w, b, y, lv }) => { const c = w.clubs[clubKey(y, lv)]; c.splice(c.indexOf(b), 1); delete w.players[b] }],
    ['종류 변경', ({ w, b }) => { w.players[b].position = 'P' }],
    ['내 IL', ({ w, me }) => { w.status[me].il = { sinceDay: 0, minDays: 20, long: false } }],
    ['마감', ({ w }) => { w.dayIndex = dayOf(8, 1) }],
    ['FA', ({ w }) => { w.me.freeAgent = true }],
  ]
  for (const [name, f] of stale) it(`수락 전에 ${name}이면 무산, 명단 불변`, () => {
    const s = held(); f(s)
    const clubs = JSON.stringify(s.w.clubs)
    expect(respondTrade(s.w, true)).toBe(false)
    expect(JSON.stringify(s.w.clubs)).toBe(clubs)
    expect([s.w.me.teamId, s.w.me.pendingTrade]).toEqual([s.mine, null])
    expect(s.w.news[s.w.news.length - 1].text).toContain('무산')
  })
  for (const [name, f] of stale) it(`${name}이면 거절해도 신뢰가 깎이지 않는다`, () => {
    const s = held(); f(s)
    const t0 = npcOf(s.w, 'front').trust
    expect(respondTrade(s.w, false)).toBe(false)
    expect(npcOf(s.w, 'front').trust).toBe(t0)
    expect(s.w.news.at(-1)!.text).toContain('무산')
    expect(s.w.news.at(-1)!.kind).toBeUndefined() // 성사되지 않은 트레이드는 이적시장에 싣지 않는다
  })
  it('다른 경로로 이적하면 보류가 사라진다, 은퇴해도 사라진다', () => {
    const a = held()
    const z = TEAMS.map(t => t.id).find(t => t !== a.y && t !== a.mine)!
    const other = a.w.clubs[clubKey(z, a.lv)].find(id => a.w.players[id].position !== 'P')!
    swapPlayers(a.w, a.me, other, true)
    expect([a.w.me.teamId, a.w.me.pendingTrade]).toEqual([z, null])
    const c = held(); requestRetire(c.w)
    expect(c.w.me.pendingTrade).toBeNull()
    expect(respondTrade(c.w, true)).toBe(false)
  })
})

it('10-5: 서비스 10년+5년째 true, 4년째 false, 이적 직후 false', () => {
  const { w, me, b } = vetoWorld()
  w.status[me].contract = { ...contract }
  w.status[me].mlbDays = 10 * SERVICE_DAYS_PER_YEAR
  w.year = w.me.teamSince + 4; expect(hasVeto(w)).toBe(false)
  w.year++; expect(hasVeto(w)).toBe(true)
  w.status[me].mlbDays--; expect(hasVeto(w)).toBe(false)
  w.status[me].mlbDays++
  swapPlayers(w, me, b)
  expect(hasVeto(w)).toBe(false)
})

it('noDemotion 계약이면 canSendDown reason clause, 새 계약(조항 없음)이면 ok', () => {
  const w = newWorld(), me = w.me.playerId, mine = w.me.teamId
  const mlb = w.clubs[clubKey(mine, 'MLB')], from = w.clubs[clubKey(mine, w.me.level)]
  const out = mlb.find(id => w.players[id].position !== 'P')!
  mlb[mlb.indexOf(out)] = me; from[from.indexOf(me)] = out; w.me.level = 'MLB'
  addToForty(w, mine, me)
  w.status[me].contract = { ...contract, noDemotion: true }
  expect(canSendDown(w, me)).toEqual({ ok: false, reason: 'clause' })
  w.status[me].contract = { ...contract }
  expect(canSendDown(w, me)).toEqual({ ok: true })
})

it('시즌이 끝나면 보류된 트레이드는 남지 않는다', async () => {
  const { w } = held()
  w.phase = 'postseason'; w.postseason = { ...seedPostseason(w), round: 'done' }
  await stepDay(w, { kind: 'rest' }, ruleDecisions)
  expect([w.phase, w.me.pendingTrade]).toEqual(['offseason', null])
})
