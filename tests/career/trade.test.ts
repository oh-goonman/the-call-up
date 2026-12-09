import { describe, expect, it } from 'vitest'
import { isTradeWindow, runTrades, teamMode, teamValue } from '../../src/career/trade'
import { dateOfDay } from '../../src/career/schedule'
import { advanceWeek } from '../../src/career/offseason'
import { rosterProblems } from '../../src/career/roster'
import { TEAMS } from '../../src/data/teams'
import { clubOf, clubKey, type World } from '../../src/career/world'
import { newWorld } from './fixtures'

const dayOf = (month: number, dom: number) => { for (let i = 0; i < 400; i++) { const d = dateOfDay(i); if (d.month === month && d.dom === dom) return i } throw new Error('no day') }
const setRecord = (w: World, t: string, wins: number, losses: number) => { Object.assign(w.standings[clubKey(t, 'MLB')], { w: wins, l: losses }) }
const setAll = (w: World, id: string, v: number) => { const p = w.players[id]; const o = (p.position === 'P' ? p.pitch : p.bat) as unknown as Record<string, number>; for (const k of Object.keys(o)) o[k] = v }
const aa = (w: World, t: string) => w.clubs[clubKey(t, 'AA')]
const decisions = { front: async () => ({ move: 'hold', line: '' }) } as never

describe('teamMode / teamValue', () => {
  it('승률로 contend/rebuild', () => {
    const w = newWorld()
    expect(teamMode(w, 'NYY')).toBe('contend')
    setRecord(w, 'NYY', 60, 40); expect(teamMode(w, 'NYY')).toBe('contend')
    setRecord(w, 'NYY', 40, 60); expect(teamMode(w, 'NYY')).toBe('rebuild')
  })
  it('rebuild는 어린 선수를 더 쳐준다', () => {
    const w = newWorld(), [a, b] = aa(w, 'NYY').filter(id => w.players[id].position !== 'P')
    setAll(w, a, 50); setAll(w, b, 50); w.players[a].age = 20; w.players[b].age = 36
    setRecord(w, 'NYY', 40, 60)
    expect(teamValue(w, 'NYY', a)).toBeGreaterThan(teamValue(w, 'NYY', b))
  })
})

describe('isTradeWindow', () => {
  it('날짜와 국면', () => {
    const w = newWorld()
    w.dayIndex = dayOf(7, 31); expect(isTradeWindow(w)).toBe(true)
    w.dayIndex = dayOf(8, 1); expect(isTradeWindow(w)).toBe(false)
    w.phase = 'postseason'; expect(isTradeWindow(w)).toBe(false)
    w.phase = 'offseason'; w.offseasonWeek = 2; expect(isTradeWindow(w)).toBe(false)
    w.offseasonWeek = 3; expect(isTradeWindow(w)).toBe(true)
  })
})

describe('runTrades', () => {
  const ready = () => {
    const w = newWorld(); w.dayIndex = dayOf(6, 15)
    for (const t of TEAMS) setRecord(w, t.id, 50, 50)
    setRecord(w, 'NYY', 40, 60)
    const a = aa(w, 'NYY').find(id => w.players[id].position !== 'P')!
    const b = aa(w, 'BOS').find(id => w.players[id].position === w.players[a].position)!
    setAll(w, b, 50); setAll(w, a, 54); w.players[a].age = 34; w.players[b].age = 20
    return { w, a, b }
  }
  it('트레이드가 성사되고 명단이 유지된다', () => {
    const { w } = ready()
    const r = runTrades(w)
    expect(r.length).toBeGreaterThan(0)
    const seen = r.flatMap(t => [t.a, t.b]); expect(new Set(seen).size).toBe(seen.length)
    expect(rosterProblems(w)).toEqual([])
    expect(w.news.some(n => n.text.includes('↔'))).toBe(true)
    expect(r.length).toBeLessThanOrEqual(6)
  })
  it('마감 다음 날은 아무것도 하지 않고 RNG도 쓰지 않는다', () => {
    const { w } = ready(); w.dayIndex = dayOf(8, 1)
    const before = JSON.stringify([w.clubs, w.rngState, w.news])
    expect(runTrades(w)).toEqual([])
    expect(JSON.stringify([w.clubs, w.rngState, w.news])).toBe(before)
  })
  it('IL·부상·웨이버·내 선수는 거래하지 않는다', () => {
    const { w } = ready()
    const ids = new Set<string>()
    for (const t of TEAMS) for (const id of w.clubs[clubKey(t.id, 'MLB')].concat(aa(w, t.id), w.clubs[clubKey(t.id, 'AAA')])) {
      if (id === w.me.playerId) ids.add(id)
      else if (ids.size % 3 === 1) { w.status[id].injury = { name: 'x', daysLeft: 5, spec: { name: 'x', severity: 'minor', minDays: 1, maxDays: 9 } }; ids.add(id) }
      else if (ids.size % 3 === 2) { w.waivers.push({ id, teamId: t.id, sinceDay: 0 }); ids.add(id) }
      else { w.status[id].il = { sinceDay: 0, minDays: 20, long: false }; ids.add(id) }
    }
    expect(runTrades(w)).toEqual([])
  })
  it('비시즌 3주차 advanceWeek', async () => {
    const w = newWorld(); w.phase = 'offseason'; w.offseasonWeek = 2
    await advanceWeek(w, decisions); await advanceWeek(w, decisions)
    expect(rosterProblems(w)).toEqual([])
    expect(clubOf(w, w.me.playerId)).toBeTruthy()
  })
})
