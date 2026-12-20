import { expect, test } from 'vitest'
import { draftSequence, runAmateurDraft } from '../../src/career/draft'
import { teamCap } from '../../src/career/negotiation'
import { respondConsent } from '../../src/career/offseason'
import { settleQo } from '../../src/career/qo'
import { canSendDown, rosterProblems, serviceYears } from '../../src/career/roster'
import { returnRule5 } from '../../src/career/rule5'
import { dfa, resolveWaivers } from '../../src/career/waivers'
import { clubKey, emptyStat, statOf, type World } from '../../src/career/world'
import { TEAMS } from '../../src/data/teams'
import { newWorld } from './fixtures'

const SEASON = 172
const setAll = (w: World, id: string, v: number) => {
  const p = w.players[id]
  for (const r of [p.bat, p.pitch ?? {}] as Record<string, number>[]) for (const k of Object.keys(r)) r[k] = v
}
/** 타격 성적을 아주 나쁘게 */
const slump = (w: World, id: string) => { const s = statOf(w, id); s.g = 80; s.bat = { ...emptyStat().bat, pa: 300, ab: 290, h: 30, k: 120 } }
const mlbHitter = (w: World, team: string) => w.clubs[clubKey(team, 'MLB')].find(id => w.players[id].position !== 'P' && id !== w.me.playerId)!
const vet = (w: World, id: string, years = 6) => { w.status[id].mlbDays = years * SEASON; w.status[id].optionsUsed = 0; w.status[id].contract = null }

/** 내 선수를 MLB로 올려 서비스 5년 이상의 40인 선수로 만든다 */
function myVet(): World {
  const w = newWorld(1), me = w.me.playerId, t = w.me.teamId
  const mlb = w.clubs[clubKey(t, 'MLB')], from = w.clubs[clubKey(t, w.me.level)]
  const out = mlb.find(id => w.players[id].position === w.players[me].position)!
  from[from.indexOf(me)] = out; mlb[mlb.indexOf(out)] = me
  w.forty[t] = w.forty[t].filter(id => id !== out).concat(me)
  w.me.level = 'MLB'; vet(w, me)
  return w
}

test('서비스 5년 이상은 동의 없이 마이너로 내릴 수 없다', () => {
  const w = myVet()
  expect(canSendDown(w, w.me.playerId)).toEqual({ ok: false, reason: 'service' })
  w.status[w.me.playerId].mlbDays = 4 * SEASON
  expect(canSendDown(w, w.me.playerId)).toEqual({ ok: true })
})

test('마이너행을 거부하면 남고, 성적이 아주 나쁘면 DFA된다', () => {
  for (const bad of [false, true]) {
    const w = myVet()
    if (bad) slump(w, w.me.playerId)
    w.me.pendingConsent = { to: 'AAA', reason: 'service' }
    respondConsent(w, false)
    expect(w.waivers.some(x => x.id === w.me.playerId), String(bad)).toBe(bad)
    expect(w.me.level).toBe(bad ? 'AAA' : 'MLB')
    expect(rosterProblems(w)).toEqual([])
  }
})

test('QO 거절 선수를 영입한 구단은 2라운드 지명권을 잃는다', () => {
  const w = newWorld(1), [from, to] = w.draftOrder.filter(t => t !== w.me.teamId)
  const count = () => draftSequence(w).filter(t => t === to).length
  const before = count(), id = mlbHitter(w, from)
  w.status[id].qoFrom = from
  settleQo(w, id, to, 10_000)
  expect(count()).toBe(before - 1)
  expect(draftSequence(w).slice(0, w.draftOrder.length)).toContain(to) // 1라운드는 그대로
  w.phase = 'season'
  runAmateurDraft(w)
  expect(w.forfeits ?? []).toEqual([])
  expect(rosterProblems(w)).toEqual([])
})

test('QO 거절 선수에게 다른 구단은 덜 제시한다', () => {
  const w = newWorld(1), me = w.me.playerId, other = TEAMS.find(t => t.id !== w.me.teamId)!.id
  setAll(w, me, 66); w.players[me].age = 27
  const plain = teamCap(w, other, 'fa')!
  w.status[me].qoFrom = w.me.teamId
  expect(teamCap(w, other, 'fa')!.salaryK).toBeLessThan(plain.salaryK)
})

test('DFA: 청구가 없으면 5년 이상 선수는 방출된다', () => {
  const w = newWorld(1), t = TEAMS.find(x => x.id !== w.me.teamId)!.id, id = mlbHitter(w, t)
  setAll(w, id, 5); vet(w, id)
  dfa(w, t, id)
  resolveWaivers(w, { all: true })
  expect(w.freeAgents).toContain(id)
  expect(rosterProblems(w)).toEqual([])
})

test('DFA 대기 중에 트레이드되기도 한다: 원 소속은 선수를 돌려받는다', () => {
  let traded = 0, claimed = 0
  for (let seed = 1; seed <= 20; seed++) {
    const w = newWorld(seed), t = TEAMS.find(x => x.id !== w.me.teamId)!.id, id = mlbHitter(w, t)
    setAll(w, id, 90); vet(w, id, 4)
    for (const x of TEAMS) w.standings[clubKey(x.id, 'MLB')] = { w: 50, l: 30, rs: 0, ra: 0 } // 모두 우승을 노린다
    dfa(w, t, id)
    const r = resolveWaivers(w, { all: true })
    traded += r.traded.length; claimed += r.claimed.length
    // 소식에는 반대로 온 선수도 적는다
    for (const x of r.traded) expect(w.news.at(-1)!.text).toContain(` ↔ ${w.players[x.back].name}`)
    expect(rosterProblems(w)).toEqual([])
  }
  expect(traded).toBeGreaterThan(0); expect(claimed).toBeGreaterThan(0)
})

test('룰5 선수를 돌려보낼 때 다른 구단이 웨이버로 데려갈 수 있다', () => {
  for (const good of [true, false]) {
    const w = newWorld(1), [to, from] = w.draftOrder.filter(t => t !== w.me.teamId), id = mlbHitter(w, to)
    setAll(w, id, good ? 90 : 5); w.status[id].rule5 = { from }
    expect(returnRule5(w, id)).toBe(true)
    const now = TEAMS.find(t => w.clubs[clubKey(t.id, 'MLB')].includes(id))?.id
    if (good) { expect(now).toBeDefined(); expect([to, from]).not.toContain(now); expect(w.status[id].rule5).toEqual({ from }) }
    else { expect(w.clubs[clubKey(from, 'AAA')]).toContain(id); expect(w.status[id].rule5).toBeUndefined() }
    expect(serviceYears(w.status[id])).toBeGreaterThanOrEqual(0)
    expect(rosterProblems(w)).toEqual([])
  }
})
