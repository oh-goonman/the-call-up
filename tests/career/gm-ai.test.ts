import { describe, expect, it } from 'vitest'
import { runGmCheck } from '../../src/career/gm-ai'
import { ROSTER_FORTY } from '../../src/career/rules'
import { rosterProblems } from '../../src/career/roster'
import { TEAMS } from '../../src/data/teams'
import { clubKey, type World } from '../../src/career/world'
import { newWorld } from './fixtures'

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
  it('서비스 5년이어도 옵션이 남았으면 아무것도 안 한다', () => {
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
