import { expect, test, vi } from 'vitest'
import { stepDay } from '../../../src/career/career'
import { ruleDecisions } from '../../../src/career/decisions'
import { SEPTEMBER } from '../../../src/career/rules'
import { expandRosters, rosterProblems, shrinkRosters } from '../../../src/career/roster'
import { clubKey, type World } from '../../../src/career/world'
import { LEVELS, TEAMS } from '../../../src/data/teams'
import { newWorld } from '../../support/career'

// 무작위 부상을 끈다: 그날 메이저 선수가 다치면 부상자 대체 콜업이 9월 확대 명단보다 먼저 내 선수를 올려 확대 명단을 볼 수 없다(부상은 시험마다 직접 지정한다)
vi.mock('../../../src/career/status', async orig => ({ ...(await orig<typeof import('../../../src/career/status')>()), rollInjury: () => null }))

const active = (w: World, t: string) => w.clubs[clubKey(t, 'MLB')].filter(id => w.status[id].il === null)
/** 내 선수를 AAA의 최고 야수로 만든다(자리는 맞바꿔 26명을 지킨다) */
function starInAAA(w: World): string {
  const id = w.me.playerId, aaa = w.clubs[clubKey(w.me.teamId, 'AAA')]
  const from = w.clubs[clubKey(w.me.teamId, w.me.level)]
  if (from !== aaa) {
    const other = aaa.find(x => w.players[x].position !== 'P')!
    from[from.indexOf(id)] = other; aaa[aaa.indexOf(other)] = id; w.me.level = 'AAA'
  }
  Object.assign(w.players[id].bat, { contact: 99, power: 99, eye: 99, speed: 99, fielding: 99, arm: 99 })
  return id
}

test('9월에 28명이 되고 포스트시즌 전에 26명으로 돌아온다', () => {
  const w = newWorld(1)
  const called = expandRosters(w)
  expect(called.length).toBe(TEAMS.length * 2)
  expect(active(w, 'NYY')).toHaveLength(28)
  expect(rosterProblems(w)).toEqual([])
  expect(w.forty[w.me.teamId].length).toBeLessThanOrEqual(40)
  shrinkRosters(w)
  expect(active(w, 'NYY')).toHaveLength(26)
  expect(w.expanded).toBeUndefined()
  expect(rosterProblems(w)).toEqual([])
})

test('콜업한 선수가 먼저 내려갔어도 26명이 된다', () => {
  const w = newWorld(1)
  expandRosters(w)
  const mlb = w.clubs[clubKey('NYY', 'MLB')], aaa = w.clubs[clubKey('NYY', 'AAA')]
  const id = w.expanded!.find(x => mlb.includes(x))!
  const stay = aaa.find(x => (w.players[x].position === 'P') === (w.players[id].position === 'P'))!
  mlb[mlb.indexOf(id)] = stay; aaa[aaa.indexOf(stay)] = id
  if (!w.forty.NYY.includes(stay)) w.forty.NYY[w.forty.NYY.findIndex(x => !mlb.includes(x))] = stay
  shrinkRosters(w)
  expect(active(w, 'NYY')).toHaveLength(26)
  expect(rosterProblems(w)).toEqual([])
})

test('AAA의 내 선수가 최고면 콜업되고, 끝나면 돌아간다', () => {
  const w = newWorld(1)
  const id = starInAAA(w)
  expect(expandRosters(w)).toContain(id)
  expect(w.me.level).toBe('MLB')
  shrinkRosters(w)
  expect(w.me.level).toBe('AAA')
})

test('40인이 꽉 차도 콜업이 내 선수를 40인에서 빼지 않는다', () => {
  const w = newWorld(1)
  const t = w.me.teamId, id = w.me.playerId
  if (!w.forty[t].includes(id)) w.forty[t].push(id)
  for (const x of w.clubs[clubKey(t, 'AA')]) { if (w.forty[t].length >= 40) break; if (!w.forty[t].includes(x)) w.forty[t].push(x) }
  for (const k of Object.keys(w.players[id].bat) as (keyof typeof w.players[string]['bat'])[]) w.players[id].bat[k] = 1
  expandRosters(w)
  expect(w.forty[t]).toContain(id)
})

test('9월 첫날에 콜업 소식이 남고, 저장을 다시 읽어도 시즌 끝에 26명이 된다', async () => {
  const w = newWorld(2)
  const id = starInAAA(w)
  w.dayIndex = w.schedule.findIndex(d => d.month === SEPTEMBER)
  const { events } = await stepDay(w, { kind: 'rest' }, ruleDecisions, { fast: true })
  expect(w.expanded).toContain(id)
  expect(events.map(e => e.text)).toContain('확장 로스터로 콜업됐습니다')
  expect(w.news.map(n => n.text)).toContain(`${w.players[id].name}, 메이저리그로 승격`)
  const saved: World = JSON.parse(JSON.stringify(w))
  saved.dayIndex = saved.schedule.length - 1
  await stepDay(saved, { kind: 'rest' }, ruleDecisions, { fast: true })
  expect(saved.phase).toBe('postseason')
  expect(saved.expanded).toBeUndefined()
  expect(rosterProblems(saved)).toEqual([])
  await stepDay(saved, { kind: 'rest' }, ruleDecisions, { fast: true })
  expect(saved.expanded).toBeUndefined()
})

test('콜업 때문에 40인에서 밀린 선수는 확장이 끝나면 돌아온다', () => {
  const w = newWorld(1)
  // 올라갈 AAA 선수는 40인 밖, 40인은 꽉 참
  const aaa = w.clubs[clubKey('NYY', 'AAA')]
  w.forty.NYY = w.forty.NYY.filter(x => !aaa.includes(x))
  for (const x of [...w.clubs[clubKey('NYY', 'AA')], ...w.clubs[clubKey('NYY', 'A+')]]) { if (w.forty.NYY.length >= 40) break; if (!w.forty.NYY.includes(x)) w.forty.NYY.push(x) }
  const before = [...w.forty.NYY].sort()
  expandRosters(w)
  expect([...w.forty.NYY].sort()).not.toEqual(before)
  shrinkRosters(w)
  expect([...w.forty.NYY].sort()).toEqual(before)
  expect(w.expandedOut).toBeUndefined()
  expect(rosterProblems(w)).toEqual([])
})

test('올릴 투수가 없는 구단은 야수만 올렸다가 야수만 내린다', () => {
  const w = newWorld(1)
  const spec = { name: 'x', severity: 'minor' as const, minDays: 5, maxDays: 10 }
  for (const lv of LEVELS) if (lv !== 'MLB') for (const id of w.clubs[clubKey('NYY', lv)]) if (w.players[id].position === 'P') w.status[id].injury = { name: 'x', daysLeft: 99, spec }
  expandRosters(w)
  expect(active(w, 'NYY')).toHaveLength(27)
  shrinkRosters(w)
  expect(active(w, 'NYY')).toHaveLength(26)
  expect(active(w, 'NYY').filter(id => w.players[id].position === 'P')).toHaveLength(13)
})
