import { describe, expect, it, vi } from 'vitest'
import { ruleDecisions } from '../../src/career/decisions'
import { advanceWeek } from '../../src/career/offseason'
import { runFreeAgency, runGmCheck } from '../../src/career/gm-ai'
import { releaseToPool } from '../../src/career/freeagents'
import { overall } from '../../src/career/overall'
import { payroll, payrollRoom, salaryOf } from '../../src/career/market'
import { FA_POOL_MAX, FA_RETIRE_AGE, FA_SIGN_MARGIN, FA_SIGN_PER_WEEK, MIN_SALARY_K, ROSTER_FORTY } from '../../src/career/rules'
import { rosterProblems } from '../../src/career/roster'
import { TEAMS } from '../../src/data/teams'
import { clubKey, type World } from '../../src/career/world'
import { newWorld } from './fixtures'

import { FRONT_SIGN } from '../../src/career/front-sign'
for (const p of Object.values(FRONT_SIGN)) Object.assign(p, { margin: 0, age: 0, perWeek: 2, thrift: Infinity })
vi.mock('../../src/career/gm-ai', async orig => { const m = await orig<typeof import('../../src/career/gm-ai')>(); return { ...m, runFreeAgency: vi.fn(m.runFreeAgency) } })

const mlb = (w: World, t: string) => w.clubs[clubKey(t, 'MLB')]
const aaa = (w: World, t: string) => w.clubs[clubKey(t, 'AAA')]
const setAll = (w: World, id: string, v: number) => { const p = w.players[id]; const o = (p.position === 'P' ? p.pitch : p.bat) as unknown as Record<string, number>; for (const k of Object.keys(o)) o[k] = v }

/** NYY에서 AAA 야수 하나를 같은 포지션 MLB 선수보다 훨씬 강하게 만든다. */
function setup(w: World) {
  const m = mlb(w, 'NYY').find(id => w.players[id].position !== 'P' && id !== w.me.playerId && aaa(w, 'NYY').some(a => w.players[a].position === w.players[id].position))!
  const c = aaa(w, 'NYY').find(a => w.players[a].position === w.players[m].position)!
  setAll(w, m, 40); setAll(w, c, 90)
  w.status[m].optionsUsed = 0; w.status[m].mlbDays = 0
  return { m, c }
}

describe('runGmCheck', () => {
  it('차이가 크고 강등 가능하면 자리를 바꾼다', () => {
    const w = newWorld(), { m, c } = setup(w)
    const r = runGmCheck(w)
    expect(mlb(w, 'NYY')).toContain(c); expect(aaa(w, 'NYY')).toContain(m)
    expect(w.forty.NYY).toContain(c); expect(w.forty.NYY).toContain(m)
    expect(r.demoted).toContain(m); expect(r.promoted).toContain(c)
    expect(rosterProblems(w)).toEqual([])
  })
  it('옵션 0이고 큰 차이면 DFA', () => {
    const w = newWorld(), { m } = setup(w)
    w.status[m].optionsUsed = 3
    const r = runGmCheck(w)
    expect(r.dfa).toContain(m); expect(w.waivers.filter(x => x.id === m)).toHaveLength(1)
    expect(rosterProblems(w)).toEqual([])
  })
  it('서비스 5년 이상은 옵션이 남아도 마이너로 내리지 않는다', () => {
    const w = newWorld(), { m } = setup(w)
    w.status[m].mlbDays = 5 * 172; w.status[m].optionsUsed = 0
    runGmCheck(w)
    expect(mlb(w, 'NYY')).toContain(m); expect(w.waivers.some(x => x.id === m)).toBe(false)
  })
  it('차이가 마진보다 작으면 아무 일도 없다', () => {
    const w = newWorld(), { m, c } = setup(w)
    for (const a of aaa(w, 'NYY')) if (a !== w.me.playerId) setAll(w, a, 40)
    const r = runGmCheck(w)
    expect(r.promoted.filter(x => x === c)).toEqual([]); expect(mlb(w, 'NYY')).toContain(m)
  })
  it('내 선수는 대상이 아니다', () => {
    const w = newWorld(), me = w.me.playerId, t = w.me.teamId, pit = w.players[me].position === 'P'
    if (!mlb(w, t).includes(me)) { // 내 선수를 MLB 현역으로 끌어올린다
      const lv = aaa(w, t).includes(me) ? aaa(w, t) : w.clubs[clubKey(t, w.me.level)]
      const y = mlb(w, t).find(id => (w.players[id].position === 'P') === pit)!
      mlb(w, t)[mlb(w, t).indexOf(y)] = me; lv[lv.indexOf(me)] = y; w.me.level = 'MLB'; w.status[me].il = null
      if (!w.forty[t].includes(me)) w.forty[t].push(me)
    }
    expect(w.me.level).toBe('MLB'); expect(mlb(w, t)).toContain(me)
    setAll(w, me, 10)
    for (const id of aaa(w, t)) if (id !== me) setAll(w, id, 90)
    runGmCheck(w)
    expect(w.me.level).toBe('MLB'); expect(mlb(w, t)).toContain(me); expect(w.waivers.some(x => x.id === me)).toBe(false)
  })
  it('같은 점검에서 DFA된 선수는 같은 구단의 다음 승격 후보가 되지 않는다', () => {
    const w = newWorld()
    const pos = ['C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF', 'DH'].find(p => mlb(w, 'NYY').filter(id => w.players[id].position === p && id !== w.me.playerId).length >= 2 && aaa(w, 'NYY').some(a => w.players[a].position === p))!
    const [m1, m2] = mlb(w, 'NYY').filter(id => w.players[id].position === pos && id !== w.me.playerId).sort().slice(0, 2)
    for (const a of aaa(w, 'NYY')) if (a !== w.me.playerId && w.players[a].position === pos) setAll(w, a, 30)
    const c = aaa(w, 'NYY').find(a => w.players[a].position === pos && a !== w.me.playerId)!
    setAll(w, c, 90); setAll(w, m1, 60); setAll(w, m2, 40)
    w.status[m1].optionsUsed = 3
    w.status[m2].optionsUsed = 0; w.status[m2].mlbDays = 0
    const r = runGmCheck(w)
    expect(r.dfa).toContain(m1)
    expect(mlb(w, 'NYY')).not.toContain(m1)
    expect(r.promoted).not.toContain(m1)
    expect(rosterProblems(w)).toEqual([])
  })
  it('40인이 꽉 차도 강등된 선수는 40인에 남는다', () => {
    const w = newWorld(), { m, c } = setup(w)
    w.forty.NYY = w.forty.NYY.filter(id => id !== c)
    for (const lv of ['AA', 'A+', 'A'] as const) for (const id of w.clubs[clubKey('NYY', lv)]) if (w.forty.NYY.length < ROSTER_FORTY && id !== w.me.playerId) w.forty.NYY.push(id)
    expect(w.forty.NYY).toHaveLength(ROSTER_FORTY)
    runGmCheck(w)
    expect(w.forty.NYY).toContain(m); expect(w.forty.NYY).toContain(c)
    expect(rosterProblems(w)).toEqual([])
  })
  it('투수도 최저 MLB 투수와 AAA 최고 투수를 맞바꾼다', () => {
    const w = newWorld()
    const ps = mlb(w, 'NYY').filter(id => w.players[id].position === 'P' && id !== w.me.playerId)
    const m = ps[0], c = aaa(w, 'NYY').find(a => w.players[a].position === 'P' && a !== w.me.playerId)!
    for (const id of ps) setAll(w, id, 60)
    for (const a of aaa(w, 'NYY')) if (a !== w.me.playerId) setAll(w, a, 40)
    setAll(w, m, 30); setAll(w, c, 90)
    w.status[m].optionsUsed = 0; w.status[m].mlbDays = 0
    const r = runGmCheck(w)
    expect(r.demoted).toContain(m); expect(mlb(w, 'NYY')).toContain(c); expect(aaa(w, 'NYY')).toContain(m)
    expect(rosterProblems(w)).toEqual([])
  })
  it('구단당 2건 이하·결정적', () => {
    const a = newWorld(), b = newWorld()
    for (const w of [a, b]) for (const id of mlb(w, 'NYY')) if (id !== w.me.playerId) setAll(w, id, 30)
    for (const w of [a, b]) for (const id of aaa(w, 'NYY')) if (id !== w.me.playerId) setAll(w, id, 90)
    const before = Object.fromEntries(TEAMS.map(t => [t.id, [...mlb(a, t.id)]]))
    const ra = runGmCheck(a), rb = runGmCheck(b)
    expect(ra).toEqual(rb)
    for (const t of TEAMS) expect(mlb(a, t.id).filter(id => !before[t.id].includes(id)).length).toBeLessThanOrEqual(2)
    expect(mlb(a, 'NYY').filter(id => !b.clubs[clubKey('NYY', 'MLB')].includes(id))).toEqual([])
  })
})

describe('runFreeAgency', () => {
  const ids = TEAMS.map(t => t.id)
  const mlbP = (w: World, t: string) => mlb(w, t).filter(id => w.players[id].position === 'P' && id !== w.me.playerId)
  /** 풀에 강한 투수들을 만들고, BOS만 예산 여유가 있게 한다(다른 구단은 연봉 폭탄으로 초과). */
  function pool(w: World, n = 1, lowBos = true) {
    const fs: string[] = []
    for (let i = 0; i < n; i++) { const id = mlbP(w, 'NYY')[i]; releaseToPool(w, 'NYY', id); setAll(w, id, 70 - i); fs.push(id) }
    for (const t of ids) {
      const f = w.forty[t].find(id => id !== w.me.playerId && !fs.includes(id))!
      w.status[f].contract = t === 'BOS' ? null : { salaryK: 1e9, yearsLeft: 1 }
    }
    for (const id of w.forty.BOS) if (id !== w.me.playerId) w.status[id].contract = null
    if (lowBos) for (const id of mlbP(w, 'BOS')) setAll(w, id, 30)
    return fs
  }
  const lowOf = (w: World, t: string) => mlbP(w, t).reduce((a, b) => (overall(w.players[b]) < overall(w.players[a]) || (overall(w.players[b]) === overall(w.players[a]) && b < a) ? b : a))

  it('예산 여유 있는 구단이 영입: 연봉·payroll·풀·구조', () => {
    const w = newWorld(), [f] = pool(w), low = lowOf(w, 'BOS')
    const before = payroll(w, 'BOS'), sal = salaryOf(w, low)
    const r = runFreeAgency(w)
    const s = r.signed.find(x => x.id === f)!
    expect(s.teamId).toBe('BOS'); expect(mlb(w, 'BOS')).toContain(f); expect(w.freeAgents).toContain(low)
    expect(w.status[f].contract!.salaryK).toBe(s.salaryK)
    expect(payroll(w, 'BOS')).toBe(before - sal + r.signed.filter(x => x.teamId === 'BOS').reduce((a, x) => a + x.salaryK, 0) - 0)
    expect(payrollRoom(w, 'BOS')).toBeGreaterThanOrEqual(0)
    expect(r.signed.every(x => x.teamId === 'BOS')).toBe(true)
    expect(rosterProblems(w)).toEqual([])
  })
  it('구단당 한 번에 FA_SIGN_PER_WEEK건까지', () => {
    const w = newWorld(); pool(w, 4)
    const r = runFreeAgency(w)
    expect(r.signed.length).toBe(FA_SIGN_PER_WEEK)
    expect(rosterProblems(w)).toEqual([])
  })
  it('예산이 모자라면 영입하지 않는다', () => {
    const w = newWorld(); pool(w)
    for (const id of w.forty.BOS) if (id !== w.me.playerId) w.status[id].contract = { salaryK: 1e9, yearsLeft: 1 }
    expect(runFreeAgency(w).signed).toEqual([])
  })
  it('능력치 차이가 FA_SIGN_MARGIN보다 작으면 영입하지 않는다', () => {
    const w = newWorld(); const [f] = pool(w, 1, false)
    for (const t of ids) for (const id of mlbP(w, t)) setAll(w, id, 70 - FA_SIGN_MARGIN + 1)
    setAll(w, f, 70)
    expect(runFreeAgency(w).signed).toEqual([])
  })
  it('내 선수는 대체 기준도 대체 대상도 아니다', () => {
    const w = newWorld(1, { position: 'P', pitchStyles: { s1: 'power', s2: 'aggressive', s3: 'strikeout' } })
    const me = w.me.playerId, tid = w.me.teamId
    const [f] = pool(w, 1, false)
    for (const t of ids) for (const id of mlbP(w, t)) setAll(w, id, 60)
    if (!mlb(w, tid).includes(me)) { // 내 선수를 MLB 투수 자리에 앉힌다
      const club = clubKey(tid, w.me.level), other = mlbP(w, tid)[0]
      w.clubs[club][w.clubs[club].indexOf(me)] = other; mlb(w, tid)[mlb(w, tid).indexOf(other)] = me
    }
    setAll(w, me, 1); setAll(w, f, 62)
    for (const id of w.forty[tid]) if (id !== me) w.status[id].contract = null
    const r = runFreeAgency(w)
    expect(r.signed).toEqual([]); expect(w.freeAgents).not.toContain(me)
    setAll(w, f, 70)
    runFreeAgency(w)
    expect(w.freeAgents).not.toContain(me)
  })
  it('시장가가 최저 연봉인 FA도 요구액은 MIN_SALARY_K 미만이 되지 않는다(음의 스프레드)', () => {
    const w = newWorld(), fs = pool(w, 8)
    for (const f of fs) setAll(w, f, 40)
    const signed = [0, 1, 2, 3].flatMap(() => runFreeAgency(w).signed)
    expect(signed.length).toBeGreaterThanOrEqual(4)
    for (const s of signed) { expect(s.salaryK).toBeGreaterThanOrEqual(MIN_SALARY_K); expect(w.status[s.id].contract!.salaryK).toBeGreaterThanOrEqual(MIN_SALARY_K) }
  })
  it('결정적', () => {
    const run = () => { const w = newWorld(); pool(w, 8); for (const t of ids) for (const id of w.forty[t]) if (id !== w.me.playerId) w.status[id].contract = null; for (const t of ids) for (const id of mlbP(w, t)) setAll(w, id, 30); const r = runFreeAgency(w); return { r, s: JSON.stringify(w) } }
    const a = run(), b = run()
    expect(new Set(a.r.signed.map(x => x.teamId)).size).toBeGreaterThan(1); expect(a.r).toEqual(b.r); expect(a.s).toBe(b.s)
  })
  it('final: 은퇴·흡수·풀 상한, 구조 유효', () => {
    const w = newWorld()
    const rel: string[] = []
    for (const t of ids) for (const id of w.forty[t]) if (id !== w.me.playerId) w.status[id].contract = { salaryK: 1e9, yearsLeft: 1 } // 예산 초과로 영입 단계를 막는다
    for (const t of ids.slice(0, 15)) for (let k = 0; k < 6; k++) { const id = mlb(w, t).filter(x => x !== w.me.playerId && w.status[x].il === null)[k]; releaseToPool(w, t, id); rel.push(id) }
    expect(w.freeAgents.length).toBeGreaterThan(FA_POOL_MAX)
    const old = rel[0], weak = rel[1]
    w.players[old].age = FA_RETIRE_AGE; setAll(w, weak, 20)
    const r = runFreeAgency(w, { final: true })
    expect(w.freeAgents.length).toBeLessThanOrEqual(FA_POOL_MAX)
    expect(r.retired).toContain(old); expect(r.retired).toContain(weak)
    for (const id of r.retired) { expect(w.players[id]).toBeUndefined(); expect(w.status[id]).toBeUndefined(); expect(w.freeAgents).not.toContain(id) }
    for (const id of w.freeAgents) expect(w.players[id]).toBeDefined()
    expect(r.absorbed.length).toBeGreaterThan(0)
    expect(rosterProblems(w)).toEqual([])
  })
  it('final이 아니면 풀을 줄이지 않는다', () => {
    const w = newWorld()
    for (const t of ids.slice(0, 15)) for (let k = 0; k < 6; k++) releaseToPool(w, t, mlb(w, t).filter(x => x !== w.me.playerId && w.status[x].il === null)[k])
    const n = w.freeAgents.length
    const r = runFreeAgency(w)
    expect(r.retired).toEqual([]); expect(r.absorbed).toEqual([])
    expect(w.freeAgents.length).toBe(n)
  })
})

describe('advanceWeek의 FA 영입', () => {
  it('4주차부터 매주 일반, 마지막 주는 final로 호출한다', async () => {
    const w = newWorld(); w.phase = 'offseason'; w.year = 2028 // 국제전이 없는 해
    const spy = vi.mocked(runFreeAgency); spy.mockClear()
    for (let wk = 0; wk < 20; wk++) { w.offseasonWeek = wk; await advanceWeek(w, ruleDecisions) }
    expect(spy.mock.calls.map(c => c[1])).toEqual([...Array<undefined>(16).fill(undefined), { final: true }])
  })
})
