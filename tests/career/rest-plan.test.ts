import { expect, test } from 'vitest'
import { REST_PLAN } from '../../src/career/rules'
import { askLineup } from '../../src/career/career'
import { ruleDecisions } from '../../src/career/decisions'
import { restReason } from '../../src/career/lineup'
import { clubKey, type World } from '../../src/career/world'
import { TEAMS } from '../../src/data/teams'
import { newWorld } from './fixtures'

const key = (w: World, team = w.me.teamId) => clubKey(team, 'MLB')
const hitters = (w: World, team: string) => w.clubs[key(w, team)].filter(id => w.players[id].position !== 'P')
/** 팀이 g경기를 치른 날의 정기 휴식 여부 */
const plan = (w: World, team: string, id: string, g: number) => { w.standings[key(w, team)].w = g; return restReason(w, w.clubs[key(w, team)], w.players[id], 0) === 'plan' }
const restDays = (w: World, team: string, id: string) => Array.from({ length: 162 }, (_, g) => g).filter(g => plan(w, team, id, g)).length

test('포수와 다른 주전은 REST_PLAN의 범위 안에서 정기적으로 쉰다', () => {
  const w = newWorld(1)
  let all = 0, rested = 0
  for (const t of TEAMS.slice(0, 10)) for (const id of hitters(w, t.id)) {
    const n = restDays(w, t.id, id), age = w.players[id].age
    all++
    if (!n) continue // 대신 볼 선수가 없는 자리(유격수·중견수 등)는 쉬지 않는다
    rested++
    const [lo, hi] = w.players[id].position === 'C' ? REST_PLAN.catcher : REST_PLAN.period
    const f = age >= REST_PLAN.oldAge ? REST_PLAN.older : 1
    expect(n).toBeGreaterThanOrEqual(Math.floor(162 / (hi * f)) - 1)
    expect(n).toBeLessThanOrEqual(Math.ceil(162 / Math.max(2, lo * f)) + 1)
  }
  expect(rested / all).toBeGreaterThan(0.7)
})
test('한 팀이 같은 날 많이 쉬지 않는다', () => {
  const w = newWorld(1), team = 'LAD'
  let most = 0
  for (let g = 0; g < 162; g++) most = Math.max(most, hitters(w, team).filter(id => plan(w, team, id, g)).length)
  expect(most).toBeLessThanOrEqual(5)
})
test('대신 나갈 선수가 없거나, 정규시즌이 아니면 정기 휴식이 없다', () => {
  const w = newWorld(1), team = 'LAD'
  const c = hitters(w, team).find(id => w.players[id].position === 'C')!
  expect(restDays(w, team, c)).toBeGreaterThan(10)
  for (const id of hitters(w, team)) if (id !== c && w.players[id].position === 'C') w.status[id].injury = { name: '테스트', daysLeft: 99, spec: { name: '테스트', severity: 'minor', minDays: 1, maxDays: 20 } }
  expect(restDays(w, team, c)).toBe(0)
  w.phase = 'postseason'
  for (const id of hitters(w, team)) expect(restDays(w, team, id)).toBe(0)
})
test('내 선수는 전력 핵심일 때만 정기 휴식을 받고, 면담에서 이유를 알려 준다', async () => {
  const w = newWorld(1), me = w.me.playerId
  expect(restDays(w, w.me.teamId, me)).toBe(0) // 마이너 클럽이라 MLB 키가 아니다: 아래에서 내 클럽으로 센다
  const mine = clubKey(w.me.teamId, w.me.level)
  const count = () => Array.from({ length: 162 }, (_, g) => { w.standings[mine].w = g; return restReason(w, w.clubs[mine], w.players[me], 0) === 'plan' }).filter(Boolean).length
  expect(count()).toBe(0)
  w.me.role = { role: 'core', plan: 'play', year: w.year, teamId: w.me.teamId, level: w.me.level }
  expect(count()).toBeGreaterThan(Math.floor(162 / (REST_PLAN.period[1] * REST_PLAN.core)) - 2)   // 핵심 선수도 시즌에 몇 번은 쉰다
  const g = Array.from({ length: 162 }, (_, i) => i).find(i => { w.standings[mine].w = i; return restReason(w, w.clubs[mine], w.players[me], 0) === 'plan' })!
  w.standings[mine].w = g; w.standings[mine].l = 0
  let text = ''
  for (let i = 0; i < 40 && !text; i++, w.dayIndex++) { const r = await askLineup(w, ruleDecisions); if (r) text = r.event.text }
  expect(text).toContain('휴식')
}, 60000)
