import { runTrades } from '../../src/career/trade'
import { denyRequests, requesters, rollRequests, REQ_GAMES } from '../../src/career/trade-request'
import { leaningsOf } from '../../src/career/leanings'
import { dateOfDay } from '../../src/career/schedule'
import { TEAMS } from '../../src/data/teams'
import { clubKey, type World } from '../../src/career/world'
import { refreshPen } from '../../src/career/pen'
import { newWorld } from './fixtures'

const dayOf = (month: number, dom: number) => { for (let i = 0; i < 400; i++) { const d = dateOfDay(i); if (d.month === month && d.dom === dom) return i } throw new Error('no day') }
/** 한 달 반쯤 지난 시즌: 모든 팀이 REQ_GAMES경기를 넘겼고, 모든 야수가 '출전형'이며 모두 벤치에 있다 */
function benchedWorld(seed = 1): World {
  const w = newWorld(seed); w.dayIndex = dayOf(6, 1)
  for (const t of TEAMS) Object.assign(w.standings[clubKey(t.id, 'MLB')], { w: 30, l: REQ_GAMES })
  for (const t of TEAMS) for (const id of w.clubs[clubKey(t.id, 'MLB')]) if (w.players[id].position !== 'P') w.status[id].lean = { rival: 'playing', loyalty: 'neutral' }
  return w
}

test('트레이드 요청: 출전형인 평균 근처 이상의 야수가 벤치에 있으면 구단당 한 명까지 요청하고, 같은 해에는 한 번만 정한다', () => {
  const w = benchedWorld()
  rollRequests(w)
  const asking = requesters(w)
  expect(asking.length).toBeGreaterThan(5)
  const teams = asking.map(id => TEAMS.find(t => w.clubs[clubKey(t.id, 'MLB')].includes(id))!.id)
  expect(new Set(teams).size).toBe(teams.length)
  for (const id of asking) { expect(w.players[id].position).not.toBe('P'); expect(leaningsOf(w, id).rival).toBe('playing') }
  const before = JSON.stringify(asking)
  rollRequests(w)   // 두 번째 호출은 아무것도 바꾸지 않는다
  expect(JSON.stringify(requesters(w))).toBe(before)
  expect(w.status[w.me.playerId].tradeReq).toBeUndefined()
})
test('트레이드 요청: 충성형은 거의 요청하지 않는다', () => {
  const a = benchedWorld(), b = benchedWorld()
  // 구단당 한 명까지라 후보가 많으면 충성형도 누군가는 요청해 상한에 막힌다: 구단마다 후보를 한 명으로 두고 견준다
  for (const w of [a, b]) for (const t of TEAMS) w.clubs[clubKey(t.id, 'MLB')].filter(id => w.players[id].position !== 'P').sort().slice(1).forEach(id => { w.status[id].lean = { rival: 'title', loyalty: 'neutral' } })
  for (const t of TEAMS) for (const id of b.clubs[clubKey(t.id, 'MLB')]) if (b.players[id].position !== 'P' && b.status[id].lean?.rival === 'playing') b.status[id].lean = { rival: 'playing', loyalty: 'loyal' }
  rollRequests(a); rollRequests(b)
  expect(requesters(b).length).toBeLessThan(requesters(a).length * 0.6)
})
test('트레이드 요청: 시즌이 끝나도 성사되지 않으면 불만 사건이 되고 요청은 지워진다', () => {
  const w = benchedWorld()
  for (const t of TEAMS) for (const id of w.clubs[clubKey(t.id, 'MLB')]) if (w.players[id].position !== 'P') w.status[id].lean = { rival: 'playing', loyalty: 'stay' }
  rollRequests(w)
  const asking = requesters(w)
  expect(asking.length).toBeGreaterThan(0)
  w.phase = 'offseason'
  denyRequests(w)
  expect(requesters(w)).toEqual([])
  const neutral = asking.filter(id => leaningsOf(w, id).loyalty === 'neutral').length
  expect(neutral).toBeGreaterThan(0); expect(neutral).toBeLessThan(asking.length)   // 중간(25%) 확률로 잔류 선호형→중립형
})
test('트레이드 요청: 트레이드 점검에서 요청자를 우선 처리하고 성사되면 요청이 지워진다', () => {
  // 시즌 중 트레이드는 드물어(점검 30번에 0~3건) 시드 몇 개에서 성사되는 경우를 찾는다
  let moved = 0, shrank = false
  for (const seed of [1, 2, 3, 4] ) {
    const w = benchedWorld(seed)
    rollRequests(w)
    const asking = requesters(w), ovs = new Set(asking)
    for (let call = 0; call < 30; call++) {
      for (const { a } of runTrades(w)) if (ovs.has(a)) { moved++; expect(w.status[a].tradeReq).toBeUndefined() }
    }
    if (requesters(w).length < asking.length) shrank = true
    if (moved) break
  }
  expect(moved).toBeGreaterThan(0)
  expect(shrank).toBe(true)
})
test('트레이드 요청: 투수도 선발이 아니고 중요하지 않은 불펜 보직에 있는 평균 이상의 출전형이면 요청한다', () => {
  const w = newWorld(1); w.dayIndex = dayOf(6, 1)
  for (const t of TEAMS) Object.assign(w.standings[clubKey(t.id, 'MLB')], { w: 30, l: REQ_GAMES })
  refreshPen(w)
  for (const t of TEAMS) for (const id of w.clubs[clubKey(t.id, 'MLB')]) if (w.players[id].position === 'P') w.status[id].lean = { rival: 'playing', loyalty: 'neutral' }
  rollRequests(w)
  const asking = requesters(w)
  const pitchers = asking.filter(id => w.players[id].position === 'P')
  expect(pitchers.length).toBeGreaterThan(0)
  for (const id of pitchers) {
    const t = TEAMS.find(t => w.clubs[clubKey(t.id, 'MLB')].includes(id))!.id
    expect(['middle', 'oneout', 'swing', 'long', 'opener', 'chase', 'mopup']).toContain(w.pen![clubKey(t, 'MLB')].roles![id])   // 마무리·셋업·선발은 요청하지 않는다
  }
})
