import { describe, expect, it } from 'vitest'
import { isTradeWindow, runTrades, teamMode, teamValue, tradeMe } from '../../src/career/trade'
import { applyFront } from '../../src/career/offseason'
import { dateOfDay } from '../../src/career/schedule'
import { overall } from '../../src/career/overall'
import { rosterProblems } from '../../src/career/roster'
import { TRADE_MARGIN, TRADES_PER_CHECK } from '../../src/career/rules'
import { TEAMS } from '../../src/data/teams'
import { clubOf, clubKey, type World } from '../../src/career/world'
import { newWorld } from './fixtures'
import { FRONT_PROSPECT } from '../../src/career/front-prospect'
for (const p of Object.values(FRONT_PROSPECT)) Object.assign(p, { prospect: 1, protect: 0, lean: 0 })

const dayOf = (month: number, dom: number) => { for (let i = 0; i < 400; i++) { const d = dateOfDay(i); if (d.month === month && d.dom === dom) return i } throw new Error('no day') }
const setRecord = (w: World, t: string, wins: number, losses: number) => { Object.assign(w.standings[clubKey(t, 'MLB')], { w: wins, l: losses }) }
const setAll = (w: World, id: string, v: number) => { const p = w.players[id]; const o = (p.position === 'P' ? p.pitch : p.bat) as unknown as Record<string, number>; for (const k of Object.keys(o)) o[k] = v }
const aa = (w: World, t: string) => w.clubs[clubKey(t, 'AA')]
const teamOf = (w: World, id: string) => { const k = clubOf(w, id); return k.slice(0, k.lastIndexOf(':')) }
const hurt = (w: World, id: string) => { w.status[id].injury = { name: 'x', daysLeft: 999, spec: { name: 'x', severity: 'minor', minDays: 1, maxDays: 999 } } }
const allIds = (w: World) => Object.values(w.clubs).flat()

/** NYY(rebuild)의 AA 야수 a(34세, 더 강함)와 BOS(contend)의 같은 포지션 AA 야수 b(20세)만 거래 가능하게 만든다. */
function pairWorld() {
  const w = newWorld(); w.dayIndex = dayOf(6, 15)
  for (const t of TEAMS) setRecord(w, t.id, 70, 30)
  setRecord(w, 'NYY', 30, 70)
  const a = aa(w, 'NYY').find(id => w.players[id].position !== 'P')!
  const b = aa(w, 'BOS').find(id => w.players[id].position === w.players[a].position)!
  setAll(w, b, 50); setAll(w, a, 54); w.players[a].age = 34; w.players[b].age = 20
  for (const id of allIds(w)) if (id !== a && id !== b && id !== w.me.playerId) hurt(w, id)
  // 파트너 추첨이 무작위라, 이 쌍이 만나는 RNG 상태를 결정적으로 찾아 둔다
  for (let st = 1; st < 2000; st++) { const c = structuredClone(w); c.rngState = st; if (runTrades(c).length) { w.rngState = st; break } }
  return { w, a, b }
}

describe('teamMode / teamValue', () => {
  it('승률로 contend/rebuild, 0경기는 contend', () => {
    const w = newWorld()
    expect(teamMode(w, 'NYY')).toBe('contend')
    setRecord(w, 'NYY', 60, 40); expect(teamMode(w, 'NYY')).toBe('contend')
    setRecord(w, 'NYY', 40, 60); expect(teamMode(w, 'NYY')).toBe('rebuild')
  })
  it('contend는 overall 그대로, rebuild는 어린 선수를 더 쳐준다', () => {
    const w = newWorld(), [a, b] = aa(w, 'NYY').filter(id => w.players[id].position !== 'P')
    setAll(w, a, 50); setAll(w, b, 50); w.players[a].age = 20; w.players[b].age = 36
    expect(teamValue(w, 'NYY', a)).toBe(overall(w.players[a]))
    setRecord(w, 'NYY', 40, 60)
    expect(teamValue(w, 'NYY', a)).toBeGreaterThan(teamValue(w, 'NYY', b))
  })
})

describe('isTradeWindow', () => {
  it('날짜와 국면', () => {
    const w = newWorld()
    w.dayIndex = 0; expect(isTradeWindow(w)).toBe(true)
    w.dayIndex = dayOf(4, 15); expect(isTradeWindow(w)).toBe(true)
    w.dayIndex = dayOf(7, 31); expect(isTradeWindow(w)).toBe(true)
    w.dayIndex = dayOf(8, 1); expect(isTradeWindow(w)).toBe(false)
    w.dayIndex = dayOf(6, 15); w.phase = 'postseason'; expect(isTradeWindow(w)).toBe(false)
    w.phase = 'offseason'
    for (const [wk, open] of [[0, false], [2, false], [3, true], [4, true], [10, true], [19, true]] as const) { w.offseasonWeek = wk; expect(isTradeWindow(w)).toBe(open) }
  })
})

describe('runTrades', () => {
  it('설계된 한 쌍만 맞교환된다', () => {
    const { w, a, b } = pairWorld()
    const r = runTrades(w)
    expect(r).toHaveLength(1); expect([r[0].a, r[0].b].sort()).toEqual([a, b].sort())
    expect(teamOf(w, a)).toBe('BOS'); expect(teamOf(w, b)).toBe('NYY')
    expect(rosterProblems(w)).toEqual([])
    expect(w.news.some(n => n.text.includes('↔') && n.text.includes(w.players[a].name))).toBe(true)
  })
  it('마진 미달이면 성사되지 않는다', () => {
    const { w, a, b } = pairWorld()
    setAll(w, a, 50); w.players[a].age = 30; w.players[b].age = 30 // 두 구단 모두 이득 없음
    expect(runTrades(w)).toEqual([])
  })
  it('여러 팀: 구단당 한 번, 상한 이하, 양쪽 마진 충족', () => {
    const w = newWorld(); w.dayIndex = dayOf(6, 15)
    TEAMS.forEach((t, i) => setRecord(w, t.id, i % 2 ? 30 : 70, i % 2 ? 70 : 30))
    const base = structuredClone(w)
    for (let st = 1; st <= 25; st++) {
    const w = structuredClone(base); w.rngState = st
    const before = structuredClone(w)
    const r = runTrades(w)
    expect(r.length).toBeGreaterThan(1); expect(r.length).toBeLessThanOrEqual(TRADES_PER_CHECK)
    const teams = r.flatMap(t => [teamOf(before, t.a), teamOf(before, t.b)])
    expect(new Set(teams).size).toBe(teams.length)
    for (const { a, b } of r) {
      const x = teamOf(before, a), y = teamOf(before, b)
      // 지명권·연봉 분담·현금·유망주가 얹힌 거래는 선수 값만으로 마진을 보지 않는다(pick-trade·package-trade 테스트가 본다)
      const extras = Object.keys(w.pickOwners ?? {}).length > 0 || (w.retained ?? []).length > 0 || Object.keys(w.cash ?? {}).length > 0 || w.news.some(n => n.text.includes('유망주'))
      if (!extras) {
        expect(teamValue(before, x, b) - teamValue(before, x, a)).toBeGreaterThanOrEqual(TRADE_MARGIN)
        expect(teamValue(before, y, a) - teamValue(before, y, b)).toBeGreaterThanOrEqual(TRADE_MARGIN)
      }
      expect(teamOf(w, a)).toBe(y); expect(teamOf(w, b)).toBe(x)
    }
    expect(rosterProblems(w)).toEqual([])
    }
  })
  it('마감 다음 날과 포스트시즌은 월드와 RNG를 건드리지 않는다', () => {
    const { w } = pairWorld()
    for (const [phase, day] of [['season', dayOf(8, 1)], ['postseason', dayOf(6, 15)]] as const) {
      w.phase = phase; w.dayIndex = day
      const before = JSON.stringify([w.clubs, w.rngState, w.news])
      expect(runTrades(w)).toEqual([])
      expect(JSON.stringify([w.clubs, w.rngState, w.news])).toBe(before)
    }
  })
  const flags: [string, (w: World, a: string, b: string) => void][] = [
    ['IL(a)', (w, a) => { w.status[a].il = { sinceDay: 0, minDays: 20, long: false } }],
    ['IL(b)', (w, _a, b) => { w.status[b].il = { sinceDay: 0, minDays: 20, long: false } }],
    ['부상(a)', (w, a) => hurt(w, a)],
    ['부상(b)', (w, _a, b) => hurt(w, b)],
    ['웨이버(a)', (w, a) => { w.waivers.push({ id: a, teamId: 'NYY', sinceDay: 0 }) }],
    ['웨이버(b)', (w, _a, b) => { w.waivers.push({ id: b, teamId: 'BOS', sinceDay: 0 }) }],
    ['내 선수(a)', (w, a) => { w.me.playerId = a }],
    ['내 선수(b)', (w, _a, b) => { w.me.playerId = b }],
  ]
  for (const [name, flag] of flags) it(`거래 제외: ${name}`, () => {
    const { w, a, b } = pairWorld()
    flag(w, a, b)
    expect(runTrades(w)).toEqual([])
  })
})

/** 내 선수(34세, 54)와 다른 구단 Y(contend)의 같은 레벨·포지션 20세(50)만 맞교환 가능하게 만든다. 내 구단은 rebuild. */
function meWorld() {
  const w = newWorld(); w.dayIndex = dayOf(6, 15)
  const mine = w.me.teamId, y = mine === 'BOS' ? 'NYY' : 'BOS', lv = w.me.level, me = w.me.playerId
  for (const t of TEAMS) setRecord(w, t.id, 70, 30)
  setRecord(w, mine, 30, 70)
  const b = w.clubs[clubKey(y, lv)].find(id => w.players[id].position !== 'P')!
  w.players[b].position = w.players[me].position
  setAll(w, b, 50); setAll(w, me, 54); w.players[me].age = 34; w.players[b].age = 20
  // 선수 능력치 편차가 커서 다른 구단에도 맞교환 상대가 생기니, Y 말고는 부상으로 막아 둔다
  for (const t of TEAMS) if (t.id !== mine && t.id !== y) for (const id of w.clubs[clubKey(t.id, lv)]) hurt(w, id)
  return { w, mine, y, lv, me, b }
}

describe('tradeMe', () => {
  it('성사: 팀이 바뀌고 레벨은 그대로, 클럽과 일치, pending 해제', () => {
    const { w, y, lv, me, b } = meWorld()
    w.me.pendingConsent = { to: 'A', reason: 'clause' }
    expect(tradeMe(w)).toMatchObject({ to: y, swapped: b, official: { text: expect.stringContaining(' ↔ ') } })
    expect(w.me.teamId).toBe(y); expect(w.me.level).toBe(lv)
    expect(teamOf(w, me)).toBe(y); expect(w.me.pendingOffer).toBeNull(); expect(w.me.pendingConsent).toBeNull()
    expect(rosterProblems(w)).toEqual([])
  })
  it('마감 이후 null, IL·웨이버 대기 null, 월드 불변', () => {
    const cases: [string, (w: World, me: string) => void][] = [
      ['마감', w => { w.dayIndex = dayOf(8, 1) }],
      ['IL', (w, me) => { w.status[me].il = { sinceDay: 0, minDays: 20, long: false } }],
      ['웨이버', (w, me) => { w.waivers.push({ id: me, teamId: w.me.teamId, sinceDay: 0 }) }],
    ]
    for (const [, f] of cases) {
      const { w, me } = meWorld(); f(w, me)
      const before = JSON.stringify(w)
      expect(tradeMe(w)).toBeNull(); expect(JSON.stringify(w)).toBe(before)
    }
  })
  it('상대가 IL·부상·웨이버이거나 마진 미달이면 null', () => {
    const cases: ((w: World, b: string) => void)[] = [
      (w, b) => { w.status[b].il = { sinceDay: 0, minDays: 20, long: false } },
      (w, b) => hurt(w, b),
      (w, b) => { w.waivers.push({ id: b, teamId: 'X', sinceDay: 0 }) },
      (w, b) => { w.players[b].age = 40 },
    ]
    for (const f of cases) { const { w, b } = meWorld(); f(w, b); expect(tradeMe(w)).toBeNull() }
  })
})

describe('applyFront trade', () => {
  it('트레이드 불가 기간이면 소식만 남기고 월드는 그대로', () => {
    const { w } = meWorld(); w.dayIndex = dayOf(8, 1)
    const before = JSON.stringify(w), notes: [string, string][] = []
    applyFront(w, 'trade', '대사', (k, t) => notes.push([k, t]))
    expect(JSON.stringify(w)).toBe(before)
    expect(notes).toEqual([['news', '받겠다는 팀이 없습니다']])
  })
  it('성사되면 trade 이벤트', () => {
    const { w, y } = meWorld(), notes: [string, string][] = []
    applyFront(w, 'trade', '대사', (k, t) => notes.push([k, t]))
    expect(w.me.teamId).toBe(y); expect(notes[0][0]).toBe('trade')
  })
  it('IL이면 아무것도 하지 않는다', () => {
    const { w, me } = meWorld(); w.status[me].il = { sinceDay: 0, minDays: 20, long: false }
    const before = JSON.stringify(w), notes: string[] = []
    applyFront(w, 'trade', '대사', (_k, t) => notes.push(t))
    expect(JSON.stringify(w)).toBe(before); expect(notes).toEqual([])
  })
})
