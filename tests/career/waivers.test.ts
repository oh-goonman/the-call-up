import { describe, expect, it, vi } from 'vitest'
import { moveMe } from '../../src/career/offseason'
import { stepDay } from '../../src/career/career'
import { ruleDecisions } from '../../src/career/decisions'
import { claimants, dfa, resolveWaivers } from '../../src/career/waivers'
import { overall } from '../../src/career/overall'
import { rosterProblems } from '../../src/career/roster'
import { fromJson, toJson } from '../../src/save'
import { clubKey, clubOf, type World } from '../../src/career/world'
import { TEAMS } from '../../src/data/teams'
import { newWorld, playedLog, nextWeek } from './fixtures'
import { FRONT_PROSPECT } from '../../src/career/front-prospect'
import { FRONT_MOVE } from '../../src/career/front-move'
for (const p of Object.values(FRONT_MOVE)) Object.assign(p, { swap: 1, dfa: 1, games: 1, mlb: 1, idle: 1, promote: 0, patience: 0, protect: 0 }) // 프런트 성향과 무관한 시험
for (const p of Object.values(FRONT_PROSPECT)) Object.assign(p, { prospect: 1, protect: 0, lean: 0 })

const mlb = (w: World, t: string) => w.clubs[clubKey(t, 'MLB')]
const aaa = (w: World, t: string) => w.clubs[clubKey(t, 'AAA')]
const setAll = (w: World, id: string, v: number) => { const p = w.players[id]; const o = (p.position === 'P' ? p.pitch : p.bat) as unknown as Record<string, number>; for (const k of Object.keys(o)) o[k] = v }
const pick = (w: World, t: string, p: boolean) => mlb(w, t).find(id => (w.players[id].position === 'P') === p && id !== w.me.playerId)!

describe('dfa', () => {
  it('투수 DFA: AAA로 내려가 40인에서 빠지고 대체자가 올라온다', () => {
    const w = newWorld(), id = pick(w, 'NYY', true)
    const { replacement } = dfa(w, 'NYY', id)
    expect(w.forty.NYY).not.toContain(id)
    expect(aaa(w, 'NYY')).toContain(id)
    expect(mlb(w, 'NYY')).toContain(replacement)
    expect(w.forty.NYY).toContain(replacement)
    expect(w.waivers).toEqual([{ id, teamId: 'NYY', sinceDay: w.dayIndex }])
    expect(rosterProblems(w)).toEqual([])
  })
  it('야수 DFA: 같은 포지션 대체가 올라온다', () => {
    const w = newWorld(), id = pick(w, 'NYY', false), pos = w.players[id].position
    const { replacement } = dfa(w, 'NYY', id)
    expect(aaa(w, 'NYY')).toContain(id)
    expect(w.players[replacement].position).toBe(pos)
  })
  it('IL 선수·대기 중 선수는 던진다', () => {
    const w = newWorld(), id = pick(w, 'NYY', true), id2 = pick(w, 'NYY', false)
    w.status[id2].il = { sinceDay: 0, minDays: 10, long: false }
    expect(() => dfa(w, 'NYY', id2)).toThrow()
    dfa(w, 'NYY', id)
    expect(() => dfa(w, 'NYY', id)).toThrow()
  })
})

describe('dfa AAA 고정', () => {
  it('AAA에 같은 포지션이 없어도 AAA로 내려가고 정산이 던지지 않는다', () => {
    const w = newWorld(), id = pick(w, 'NYY', false), pos = w.players[id].position
    for (const x of aaa(w, 'NYY')) if (w.players[x].position === pos) w.players[x].position = pos === 'C' ? '1B' : 'C'
    dfa(w, 'NYY', id)
    expect(clubOf(w, id)).toBe(clubKey('NYY', 'AAA'))
    w.dayIndex += 7
    expect(() => resolveWaivers(w)).not.toThrow()
    expect(rosterProblems(w)).toEqual([])
  })
})

describe('claimants', () => {
  const setup = () => {
    const w = newWorld(), id = pick(w, 'NYY', true)
    dfa(w, 'NYY', id)
    for (const t of TEAMS) for (const x of aaa(w, t.id)) if (x !== id && w.players[x].position === 'P') w.players[x].pitch = { ...w.players[id].pitch! }
    return { w, id }
  }
  it('청구 후보 / null / 승률 순', () => {
    const { w, id } = setup()
    const wv = w.waivers[0]
    const worst = (t: string) => aaa(w, t).filter(x => w.players[x].position === 'P' && x !== w.me.playerId).reduce((a, b) => (overall(w.players[b]) < overall(w.players[a]) ? b : a))
    // 모든 구단의 AAA 투수가 DFA 선수와 동급 → 청구 없음
    expect(claimants(w, wv)).toBeNull()
    // 두 구단의 최저를 낮춘다
    for (const t of ['BOS', 'TOR']) {
      const x = worst(t)
      setAll(w, x, 1)
    }
    expect(overall(w.players[id])).toBeGreaterThanOrEqual(overall(w.players[worst('BOS')]) + 2)
    w.standings[clubKey('BOS', 'MLB')] = { w: 10, l: 30, rs: 0, ra: 0 }
    w.standings[clubKey('TOR', 'MLB')] = { w: 30, l: 10, rs: 0, ra: 0 }
    expect(claimants(w, wv)!.claimant).toBe('BOS')
    w.standings[clubKey('TOR', 'MLB')] = { w: 5, l: 30, rs: 0, ra: 0 }
    const c = claimants(w, wv)!
    expect(c.claimant).toBe('TOR')
    expect(c.swapOut).toBe(worst('TOR'))
  })
})

describe('resolveWaivers', () => {
  it('swapOut이 청구 구단 40인 밖이고 40인이 꽉 차도 MLB 현역을 쫓아내지 않는다', () => {
    const w = newWorld(), id = pick(w, 'NYY', true)
    dfa(w, 'NYY', id)
    const x = aaa(w, 'BOS').find(y => w.players[y].position === 'P' && y !== w.me.playerId)!
    setAll(w, x, 1)
    for (const t of TEAMS) w.standings[clubKey(t.id, 'MLB')] = { w: 40, l: 0, rs: 0, ra: 0 }
    w.standings[clubKey('BOS', 'MLB')] = { w: 0, l: 40, rs: 0, ra: 0 }
    w.forty.BOS = w.forty.BOS.filter(y => y !== x)
    for (const lv of ['AAA', 'AA', 'A'] as const) for (const y of w.clubs[clubKey('BOS', lv)]) if (y !== x && w.forty.BOS.length < 40 && !w.forty.BOS.includes(y)) w.forty.BOS.push(y)
    expect(w.forty.BOS.length).toBe(40)
    w.dayIndex += 7
    const r = resolveWaivers(w)
    expect(r.claimed).toEqual([{ id, to: 'BOS' }])
    expect(w.forty.BOS).toContain(id)
    expect(rosterProblems(w)).toEqual([])
  })
  const lowered = (w: World, t: string) => {
    const x = aaa(w, t).find(id => w.players[id].position === 'P' && id !== w.me.playerId)!
    setAll(w, x, 1)
    return x
  }
  it('6일은 대기, 7일에 청구', () => {
    const w = newWorld(), id = pick(w, 'NYY', true)
    dfa(w, 'NYY', id)
    lowered(w, 'BOS')
    const so = claimants(w, w.waivers[0])!.swapOut
    w.dayIndex += 6
    expect(resolveWaivers(w)).toEqual({ claimed: [], traded: [], outrighted: [] })
    expect(w.waivers).toHaveLength(1)
    w.dayIndex += 1
    const r = resolveWaivers(w)
    expect(r.claimed.map(c => c.id)).toEqual([id])
    expect(w.waivers).toEqual([])
    const to = r.claimed[0].to
    expect(clubOf(w, id)).toBe(clubKey(to, 'AAA'))
    expect(w.forty[to]).toContain(id)
    expect(w.freeAgents).toContain(so) // 청구 팀이 밀려난 약한 선수를 방출한다
    expect(w.status[so].faFrom).toBe(to)
    expect(rosterProblems(w)).toEqual([])
  })
  it('청구 없음 -> outright', () => {
    const w = newWorld(), id = pick(w, 'NYY', true)
    w.status[id].mlbDays = 0 // 5년 이상이면 방출한다
    dfa(w, 'NYY', id)
    for (const t of TEAMS) for (const x of aaa(w, t.id)) if (x !== id) w.status[x].il = { sinceDay: 0, minDays: 1, long: false }
    const n = w.forty.NYY.length
    w.dayIndex += 7
    expect(resolveWaivers(w).outrighted).toEqual([id])
    expect(w.status[id].outrighted).toBe(true)
    expect(clubOf(w, id)).toBe(clubKey('NYY', 'AAA'))
    expect(w.forty.NYY).not.toContain(id)
    expect(w.forty.NYY.length).toBe(n)
  })
  it('all 옵션과 삭제된 선수', () => {
    const w = newWorld(), id = pick(w, 'NYY', true)
    dfa(w, 'NYY', id)
    w.waivers.push({ id: 'ghost', teamId: 'NYY', sinceDay: w.dayIndex })
    const r = resolveWaivers(w, { all: true })
    expect(r.claimed.length + r.outrighted.length).toBe(1)
    expect(w.waivers).toEqual([])
  })
  it('내 선수 청구', () => {
    const w = newWorld(1, { position: 'P', pitchStyles: { s1: 'power', s2: 'aggressive', s3: 'strikeout' } })
    const me = w.me
    // 내 선수를 NYY MLB로 옮긴다
    const from = clubKey(me.teamId, me.level), club = w.clubs[from]
    const other = pick(w, 'NYY', true)
    if (me.teamId === 'NYY' && me.level === 'MLB') { /* already */ } else {
      const k = clubOf(w, other), o = w.clubs[k], i = club.indexOf(me.playerId), j = o.indexOf(other)
      club[i] = other; o[j] = me.playerId
      me.teamId = 'NYY'; me.level = 'MLB'
      w.forty[from.split(':')[0]] = w.forty[from.split(':')[0]].filter(x => x !== other)
      w.forty.NYY = w.forty.NYY.filter(x => x !== other); w.forty.NYY.push(me.playerId)
    }
    w.players[me.playerId].pitch = { ...w.players[other].pitch! }
    setAll(w, me.playerId, 99)
    me.level = 'MLB'
    dfa(w, 'NYY', me.playerId)
    expect(me.level).toBe('AAA')
    lowered(w, 'BOS')
    w.standings[clubKey('BOS', 'MLB')] = { w: 0, l: 40, rs: 0, ra: 0 }
    w.dayIndex += 7
    const r = resolveWaivers(w)
    expect(r.claimed.length).toBe(1)
    expect(me.teamId).toBe(r.claimed[0].to)
    expect(me.level).toBe('AAA')
    expect(clubOf(w, me.playerId)).toBe(clubKey(me.teamId, 'AAA'))
  })
  it('저장·복원해도 같은 결판', () => {
    const w = newWorld(), id = pick(w, 'NYY', true)
    dfa(w, 'NYY', id); lowered(w, 'BOS')
    const r0 = fromJson(toJson(w)); if (!r0.ok) throw new Error('load'); const w2 = r0.world
    w.dayIndex += 7; w2.dayIndex += 7
    expect(resolveWaivers(w2)).toEqual(resolveWaivers(w))
  })
})

describe('내 선수의 웨이버 정산', () => {
  const dfaMe = (w: World) => { moveMe(w, 'MLB'); w.status[w.me.playerId].optionsUsed = 3; return w.me.playerId }
  it('비시즌 2주차 DFA는 3주차에 결판나 다음 시즌에 남지 않는다', async () => {
    const w = newWorld(1)
    const id = dfaMe(w)
    w.phase = 'offseason'; w.offseasonWeek = 2; w.dayIndex = 200; playedLog(w, 20)
    const d = { ...ruleDecisions, front: async () => ({ move: 'demote' as const, line: '테스트' }) }
    await nextWeek(w, d)
    expect(w.waivers.map(x => x.id)).toEqual([id])
    while (w.phase === 'offseason') await nextWeek(w, d)
    expect(w.waivers).toEqual([])
    const k = clubOf(w, id)
    expect(k).toBe(clubKey(w.me.teamId, w.me.level))
    expect(rosterProblems(w)).toEqual([])
  })
  it('청구되면 pendingOffer·pendingConsent가 지워진다', () => {
    const w = newWorld(1)
    const id = dfaMe(w); setAll(w, id, 99)
    w.me.pendingOffer = 'CF' as never; w.me.pendingConsent = { to: 'AAA', reason: 'option' } as never
    dfa(w, w.me.teamId, id)
    const r = resolveWaivers(w, { all: true })
    expect(r.claimed.map(c => c.id)).toEqual([id])
    expect([w.me.pendingOffer, w.me.pendingConsent]).toEqual([null, null])
  })
  it('웨이버 대기 중에는 프런트 LLM을 부르지 않는다', async () => {
    const w = newWorld(1)
    const id = dfaMe(w); w.phase = 'season'; w.dayIndex = 13
    dfa(w, w.me.teamId, id)
    const front = vi.fn(async () => ({ move: 'hold' as const, line: '' }))
    await stepDay(w, { kind: 'rest' }, { ...ruleDecisions, front }, { fast: true })
    expect(w.dayIndex).toBe(14)
    expect(front).not.toHaveBeenCalled()
  })
})
