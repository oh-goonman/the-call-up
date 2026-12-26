import { expect, test } from 'vitest'
import { canNextDay, chooseTraining, currentItem, nextDay, openDay, resolveItem, runDay } from '../../src/career/agenda'
import { AFL_TEAMS, aflDate, createAfl, playAflDay, respondAfl, selectAfl } from '../../src/career/afl'
import { TOPICS } from '../../src/career/chat'
import { ruleDecisions } from '../../src/career/decisions'
import { finishIntl } from '../../src/career/intl/day'
import { advanceWeek } from '../../src/career/offseason'
import { AFL, SERVICE_DAYS_PER_YEAR } from '../../src/career/rules'
import { clubKey, type World } from '../../src/career/world'
import { npcOf } from '../../src/npc/state'
import { TEAMS } from '../../src/data/teams'
import { newWorld } from './fixtures'

/** 시즌이 막 끝난 AA 유망주 */
const fall = (seed = 1) => {
  const w = newWorld(seed)
  if (w.me.level !== 'AA') { const from = clubKey(w.me.teamId, w.me.level), to = clubKey(w.me.teamId, 'AA'), id = w.me.playerId
    const swap = w.clubs[to].find(x => w.players[x].position === w.players[id].position)!
    w.clubs[from][w.clubs[from].indexOf(id)] = swap; w.clubs[to][w.clubs[to].indexOf(swap)] = id; w.me.level = 'AA' }
  Object.assign(w.players[w.me.playerId].bat, { contact: 90, power: 90, eye: 90, speed: 90, fielding: 90, arm: 90 })
  Object.assign(w, { phase: 'offseason', offseasonWeek: 0, dayIndex: 200 })
  return w
}

test('선발: 구단마다 투수 4명·야수 3명 이하, 마이너의 어린 선수만', () => {
  const w = fall()
  const picks = selectAfl(w)
  for (const t of TEAMS) {
    const ids = picks[t.id]
    expect(ids.filter(id => w.players[id].position === 'P').length).toBeLessThanOrEqual(AFL.pitchers)
    expect(ids.filter(id => w.players[id].position !== 'P').length).toBeLessThanOrEqual(AFL.hitters)
    for (const id of ids) {
      expect(w.players[id].age).toBeLessThanOrEqual(AFL.maxAge)
      expect(w.status[id].mlbDays).toBeLessThan(SERVICE_DAYS_PER_YEAR)
      expect(w.clubs[clubKey(t.id, 'MLB')]).not.toContain(id)
      expect(w.clubs[clubKey(t.id, 'ROK')]).not.toContain(id)
    }
  }
  expect(picks[w.me.teamId]).toContain(w.me.playerId)
})

test('파견 구단은 팀마다 정해져 있다', () => {
  const orgs = createAfl(fall()).orgs.map(o => [...o].sort().join(' '))
  const want = ['ATL LAD MIA PIT CWS', 'LAA ATH TOR CHC BOS', 'STL SEA BAL SD CIN', 'ARI WSH COL MIN NYY', 'HOU MIL SF TB DET', 'CLE NYM PHI TEX KC']
  expect(orgs).toEqual(want.map(x => x.split(' ').sort().join(' ')))
})

test('6팀이 구단 5곳씩 나눠 갖는다', () => {
  const w = fall()
  const s = createAfl(w)
  expect(AFL_TEAMS).toHaveLength(6)
  expect(s.orgs.map(o => o.length)).toEqual([5, 5, 5, 5, 5, 5])
  expect(new Set(s.orgs.flat()).size).toBe(30)
  expect(s.stage).toBe('invite')
})

test('정규 30일 뒤 3일 토너먼트로 우승팀이 나온다', () => {
  const w = fall()
  createAfl(w); respondAfl(w, true)
  let days = 0
  while (!playAflDay(w).finished) days++
  expect(days + 1).toBe(AFL.games + 3)
  expect(w.afl!.games.slice(0, AFL.games).every(d => d.length === 3)).toBe(true)
  expect(w.afl!.games.slice(AFL.games).map(d => d.length)).toEqual([2, 2, 1])
  expect(w.afl!.champion).not.toBeNull()
  expect(w.afl!.stat.g).toBeGreaterThan(0)
})

test('날짜는 10월 3일부터 일요일을 건너뛴다', () => {
  expect(aflDate(0)).toBe('10월 3일')
  expect(aflDate(6)).toBe('10월 10일')
  expect(aflDate(AFL.games + 2)).toBe('11월 9일')
})

test('거절하면 대회를 지우고 프런트 신뢰가 내려간다', () => {
  const w = fall()
  createAfl(w)
  const before = npcOf(w, 'front').trust
  respondAfl(w, false)
  expect(w.afl).toBeUndefined()
  expect(npcOf(w, 'front').trust).toBeLessThan(before)
})

test('주를 넘기면 AFL 발표에서 멈추고, 같은 해에는 다시 열지 않는다', async () => {
  const w = fall()
  await advanceWeek(w, ruleDecisions)
  expect(w.afl?.stage).toBe('invite')
  expect(w.offseasonWeek).toBe(0)
  respondAfl(w, false)
  await advanceWeek(w, ruleDecisions)
  expect(w.afl).toBeUndefined()
  expect(w.offseasonWeek).toBe(1)
})

test('끝까지: 기록을 남기고 0주차로 돌아온다', async () => {
  const w = fall()
  createAfl(w); respondAfl(w, true)
  await finishIntl(w, ruleDecisions)
  if (w.afl) { delete w.agenda; for (const s of Object.values(w.status)) s.injury = null; await finishIntl(w, ruleDecisions) }
  expect(w.afl).toBeUndefined()
  expect(w.me.afl).toHaveLength(1)
  expect(w.me.afl![0].stat.g).toBeGreaterThan(0)
  expect(w.offseasonWeek).toBe(0)
})

const clear = (w: World) => {
  for (let item = currentItem(w); item && item.kind !== 'game' && item.kind !== 'training'; item = currentItem(w)) {
    const chat = item.kind === 'chat' ? w.me.chats!.find(c => c.id === item!.ref)! : null
    resolveItem(w, item.id, chat ? TOPICS[chat.topic].options(w, chat)[0].id : 'ok')
  }
}

test('하루 일정: 팀 미팅·훈련·경기를 거쳐 다음 날로 간다', async () => {
  const w = fall()
  createAfl(w); respondAfl(w, true)
  const a = await openDay(w, ruleDecisions)
  expect(a.intl).toBe(0)
  expect(a.items.map(i => i.kind)).toEqual(['meeting', 'training', 'game'])
  clear(w)
  await chooseTraining(w, { kind: 'rest' })
  await runDay(w, ruleDecisions)
  expect(w.afl!.day).toBe(1)
  clear(w)
  expect(canNextDay(w)).toBe(true)
  nextDay(w)
  expect((await openDay(w, ruleDecisions)).intl).toBe(1)
})

test('AFL 경기는 홈 팀의 애리조나 구장에서 실외로 치른다', async () => {
  const { AFL_PARKS } = await import('../../src/data/event-parks')
  expect(AFL_PARKS).toHaveLength(AFL_TEAMS.length)
  for (const p of AFL_PARKS) { expect(p.geometry.dist).toHaveLength(7); expect(p.indoor).toBe(false) }
  const w = fall()
  createAfl(w); respondAfl(w, true)
  const home = w.afl!.games[0].find(g => g.home === w.afl!.mine || g.away === w.afl!.mine)!.home
  const { myGame } = playAflDay(w)
  expect(myGame!.venue).toBe(AFL_PARKS[home].name)
  expect(myGame!.weather.indoor).toBe(false)
})
