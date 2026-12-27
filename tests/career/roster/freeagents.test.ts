import { describe, expect, it } from 'vitest'
import { releaseToPool, signFreeAgent } from '../../../src/career/freeagents'
import { growWorld } from '../../../src/career/growth'
import { overall } from '../../../src/career/overall'
import { rosterProblems } from '../../../src/career/roster'
import { dfa } from '../../../src/career/waivers'
import { clubKey, type World } from '../../../src/career/world'
import { LEVELS } from '../../../src/data/teams'
import { newWorld } from '../../support/career'

const mlb = (w: World, t: string) => w.clubs[clubKey(t, 'MLB')]
const pick = (w: World, t: string, p: boolean) => mlb(w, t).find(id => (w.players[id].position === 'P') === p && id !== w.me.playerId)!
const sizes = (w: World, t: string) => LEVELS.map(lv => w.clubs[clubKey(t, lv)].length)
const nowhere = (w: World, id: string) => {
  for (const ids of Object.values(w.clubs)) expect(ids).not.toContain(id)
  for (const f of Object.values(w.forty)) expect(f).not.toContain(id)
}

describe('releaseToPool', () => {
  it('MLB 투수: 풀로 가고 클럽·40인에서 빠지며 구조 유지, 신인 1명 증가', () => {
    const w = newWorld(), id = pick(w, 'NYY', true), before = sizes(w, 'NYY'), n = Object.keys(w.players).length
    w.status[id].contract = { salaryK: 900, yearsLeft: 2 }
    releaseToPool(w, 'NYY', id)
    expect(w.freeAgents).toContain(id); nowhere(w, id)
    expect(w.status[id].contract).toBeNull()
    expect(sizes(w, 'NYY')).toEqual(before)
    expect(rosterProblems(w)).toEqual([])
    expect(Object.keys(w.players).length).toBe(n + 1)
  })
  it('야수: 같은 포지션이 연쇄로 올라온다', () => {
    const w = newWorld(), id = pick(w, 'NYY', false), pos = w.players[id].position
    const aaaSame = w.clubs[clubKey('NYY', 'AAA')].filter(x => w.players[x].position === pos && x !== w.me.playerId)
    releaseToPool(w, 'NYY', id)
    expect(mlb(w, 'NYY').some(x => aaaSame.includes(x))).toBe(true)
    expect(mlb(w, 'NYY').filter(x => w.players[x].position === pos).length).toBeGreaterThan(0)
    expect(rosterProblems(w)).toEqual([])
  })
  it('IL 선수 방출', () => {
    const w = newWorld(), id = pick(w, 'NYY', true)
    const up = w.clubs[clubKey('NYY', 'AAA')].find(x => w.players[x].position === 'P' && x !== w.me.playerId && !w.forty.NYY.includes(x))!
    w.clubs[clubKey('NYY', 'AAA')].splice(w.clubs[clubKey('NYY', 'AAA')].indexOf(up), 1); mlb(w, 'NYY').push(up); w.forty.NYY.push(up)
    w.forty.NYY.splice(w.forty.NYY.indexOf(w.forty.NYY.find(x => !mlb(w, 'NYY').includes(x) && x !== w.me.playerId)!), 1)
    w.status[id].il = { sinceDay: 0, minDays: 10, long: false }
    expect(rosterProblems(w)).toEqual([])
    releaseToPool(w, 'NYY', id)
    expect(w.freeAgents).toContain(id); nowhere(w, id)
    expect(rosterProblems(w)).toEqual([])
  })
  it('40인 밖 선수(ROK) 방출', () => {
    const w = newWorld(), id = w.clubs[clubKey('NYY', 'A')].find(x => x !== w.me.playerId)!
    releaseToPool(w, 'NYY', id)
    expect(sizes(w, 'NYY')).toEqual(sizes(newWorld(), 'NYY'))
    expect(rosterProblems(w)).toEqual([])
  })
  it('웨이버 대기 선수 방출 시 웨이버 항목 삭제', () => {
    const w = newWorld(), id = pick(w, 'NYY', true)
    dfa(w, 'NYY', id)
    expect(w.waivers.some(x => x.id === id)).toBe(true)
    releaseToPool(w, 'NYY', id)
    expect(w.waivers.some(x => x.id === id)).toBe(false)
    expect(rosterProblems(w)).toEqual([])
  })
  it('내 선수는 거부', () => {
    const w = newWorld()
    expect(() => releaseToPool(w, w.me.teamId, w.me.playerId)).toThrow()
  })
  it('결정적', () => {
    const run = () => { const w = newWorld(), id = pick(w, 'NYY', false); releaseToPool(w, 'NYY', id); return JSON.stringify([w.clubs, w.forty, w.freeAgents, w.rngState]) }
    expect(run()).toBe(run())
  })
})

describe('signFreeAgent', () => {
  const pool = (w: World, t: string, p: boolean) => { const id = pick(w, t, p); releaseToPool(w, t, id); return id }
  it('투수 영입: 클럽에 들어가 계약 설정, 같은 종류 최저가 풀로', () => {
    const w = newWorld(), fa = pool(w, 'NYY', true), before = sizes(w, 'BOS')
    const club = Object.values(LEVELS).flatMap(lv => w.clubs[clubKey('BOS', lv)]).filter(x => w.players[x].position === 'P' && x !== w.me.playerId && w.status[x].il === null)
    const low = club.reduce((a, b) => (overall(w.players[b]) < overall(w.players[a]) || (overall(w.players[b]) === overall(w.players[a]) && b < a) ? b : a))
    const r = signFreeAgent(w, 'BOS', fa, { salaryK: 5000, yearsLeft: 3 })
    expect(r.released).toBe(low)
    expect(w.status[fa].contract).toEqual({ salaryK: 5000, yearsLeft: 3 })
    expect(w.freeAgents).toContain(low); expect(w.freeAgents).not.toContain(fa)
    nowhere(w, low)
    expect(Object.values(w.clubs).some(ids => ids.includes(fa))).toBe(true)
    expect(sizes(w, 'BOS')).toEqual(before)
    expect(rosterProblems(w)).toEqual([])
  })
  it('야수 영입은 같은 포지션을 대체하고 40인 소속을 잇는다', () => {
    const w = newWorld(), fa = pool(w, 'NYY', false), pos = w.players[fa].position
    w.status[fa].outrighted = true
    const { released } = signFreeAgent(w, 'BOS', fa, { salaryK: 1, yearsLeft: 1 })
    expect(w.players[released].position).toBe(pos)
    expect(w.status[fa].outrighted).toBe(false)
    expect(rosterProblems(w)).toEqual([])
  })
  it('풀에 없는 선수·내 선수는 거부', () => {
    const w = newWorld()
    expect(() => signFreeAgent(w, 'BOS', pick(w, 'NYY', true), { salaryK: 1, yearsLeft: 1 })).toThrow()
    w.freeAgents.push(w.me.playerId)
    expect(() => signFreeAgent(w, 'BOS', w.me.playerId, { salaryK: 1, yearsLeft: 1 })).toThrow()
  })
})

describe('growWorld 풀 은퇴', () => {
  it('42세는 풀과 players에서 사라진다', () => {
    const w = newWorld(), id = pick(w, 'NYY', true)
    releaseToPool(w, 'NYY', id); w.players[id].age = 41 // 성장으로 42세
    const { retired } = growWorld(w)
    expect(retired).not.toContain(id) // 클럽 은퇴 목록과 분리
    expect(w.freeAgents).not.toContain(id); expect(w.players[id]).toBeUndefined()
  })
})

describe('signFreeAgent level·null 계약', () => {
  it('level을 주면 그 레벨에서만 대체하고, 계약 null을 허용한다', () => {
    const w = newWorld(), fa = pick(w, 'NYY', true)
    releaseToPool(w, 'NYY', fa)
    const low = mlb(w, 'BOS').filter(id => w.players[id].position === 'P' && id !== w.me.playerId && w.status[id].il === null)
      .reduce((a, b) => (overall(w.players[b]) < overall(w.players[a]) || (overall(w.players[b]) === overall(w.players[a]) && b < a) ? b : a))
    const { released } = signFreeAgent(w, 'BOS', fa, null, 'MLB')
    expect(released).toBe(low); expect(mlb(w, 'BOS')).toContain(fa)
    expect(w.status[fa].contract).toBeNull(); expect(rosterProblems(w)).toEqual([])
  })
})
