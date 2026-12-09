import { describe, expect, it } from 'vitest'
import { runGmCheck } from '../../src/career/gm-ai'
import { rosterProblems } from '../../src/career/roster'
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
    w.status[m].mlbDays = 5 * 172
    runGmCheck(w)
    expect(mlb(w, 'NYY')).toContain(m); expect(w.waivers).toEqual([])
  })
  it('차이가 마진보다 작으면 아무 일도 없다', () => {
    const w = newWorld(), { m, c } = setup(w)
    for (const a of aaa(w, 'NYY')) if (a !== w.me.playerId) setAll(w, a, 40)
    const r = runGmCheck(w)
    expect(r.promoted.filter(x => x === c)).toEqual([]); expect(mlb(w, 'NYY')).toContain(m)
  })
  it('내 선수는 대상이 아니다', () => {
    const w = newWorld(), me = w.me.playerId, lv = w.me.level, t = w.me.teamId
    setAll(w, me, 10)
    runGmCheck(w)
    expect(w.me.level).toBe(lv); expect(w.me.teamId).toBe(t)
  })
  it('구단당 2건 이하·결정적', () => {
    const a = newWorld(), b = newWorld()
    for (const w of [a, b]) for (const id of mlb(w, 'NYY')) if (id !== w.me.playerId) setAll(w, id, 30)
    for (const w of [a, b]) for (const id of aaa(w, 'NYY')) if (id !== w.me.playerId) setAll(w, id, 90)
    const ra = runGmCheck(a), rb = runGmCheck(b)
    expect(ra).toEqual(rb)
    expect(ra.promoted.filter(id => a.forty.NYY.includes(id) && mlb(a, 'NYY').includes(id)).length).toBeLessThanOrEqual(2)
    expect(ra.demoted.length + ra.dfa.length).toBeLessThanOrEqual(2 * 30)
    expect(mlb(a, 'NYY').filter(id => !b.clubs[clubKey('NYY', 'MLB')].includes(id))).toEqual([])
  })
})
