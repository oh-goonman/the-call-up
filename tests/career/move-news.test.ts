import { expect, test } from 'vitest'
import { settleContracts } from '../../src/career/contracts'
import { signFreeAgent, releaseToPool } from '../../src/career/freeagents'
import { runRule5 } from '../../src/career/rule5'
import { dfa, resolveWaivers } from '../../src/career/waivers'
import { addNews, clubKey, type World } from '../../src/career/world'
import { teamDisplayName } from '../../src/data/teams'
import { newWorld } from './fixtures'
import { FRONT_PROSPECT } from '../../src/career/front-prospect'
for (const p of Object.values(FRONT_PROSPECT)) Object.assign(p, { prospect: 1, protect: 0, lean: 0 })

const team = (id: string) => teamDisplayName(id, 'MLB')
const other = (w: World, ...not: string[]) => ['NYY', 'LAD', 'BOS', 'SEA'].find(t => t !== w.me.teamId && !not.includes(t))!
const moves = (w: World) => w.news.filter(n => n.kind === 'transfer').map(n => n.text)
const setAll = (w: World, id: string, v: number) => { const p = w.players[id]; const o = (p.position === 'P' ? p.pitch : p.bat) as unknown as Record<string, number>; for (const k of Object.keys(o)) o[k] = v }

test('FA 계약은 팀·이름·조건이, 밀려난 40인 선수는 방출로 소식에 남는다', () => {
  const w = newWorld(1), a = other(w), b = other(w, a)
  const fa = w.clubs[clubKey(a, 'MLB')][0]
  releaseToPool(w, a, fa)
  const { released } = signFreeAgent(w, b, fa, { salaryK: 8000, yearsLeft: 3 }, 'MLB')
  expect(moves(w)).toContain(`FA 계약: ${team(b)} — ${w.players[fa].name} (3년 총 2400만 달러, 연평균 800만 달러)`)
  expect(moves(w)).toContain(`방출: ${team(b)} — ${w.players[released].name}`)
})

test('마이너 계약으로 흡수하는 영입은 FA 계약 소식이 없다', () => {
  const w = newWorld(1), a = other(w), b = other(w, a)
  const fa = w.clubs[clubKey(a, 'MLB')][0]
  releaseToPool(w, a, fa)
  signFreeAgent(w, b, fa, null)
  expect(moves(w).filter(t => t.startsWith('FA 계약'))).toEqual([])
})

test('웨이버 영입은 원소속과 새 팀이 소식에 남는다', () => {
  const w = newWorld(1), a = other(w)
  const id = w.clubs[clubKey(a, 'MLB')].find(x => x !== w.me.playerId)!
  setAll(w, id, 90)
  dfa(w, a, id)
  const [c] = resolveWaivers(w, { all: true }).claimed
  expect(moves(w)).toContain(`웨이버 영입: ${team(a)} → ${team(c.to)} — ${w.players[id].name}`)
})

test('계약 정산의 방출은 인원 제한 없이 팀 이름과 함께 남는다', () => {
  const w = newWorld(1)
  for (const id of [...w.forty[other(w)]]) if (id !== w.me.playerId) { w.status[id].mlbDays = 7 * 172; w.status[id].contract = { salaryK: 900, yearsLeft: 1 } }
  const r = settleContracts(w)
  const out = moves(w).filter(t => t.startsWith('방출: '))
  expect(r.freeAgents.length).toBeGreaterThan(10)
  expect(out).toHaveLength(r.freeAgents.length)
  for (const t of out) expect(t).toMatch(/^방출: .+ — .+ \((FA|논텐더)\)$/)
})

test('다른 팀끼리의 룰5 지명이 소식에 남는다', () => {
  const w = newWorld(1)
  const picks = runRule5(w).filter(p => p.from !== w.me.teamId && p.to !== w.me.teamId)
  expect(picks.length).toBeGreaterThan(0)
  for (const p of picks) expect(moves(w)).toContain(`룰5 지명: ${team(p.from)} → ${team(p.to)} — ${w.players[p.id].name}`)
})

test('소식이 넘치면 전환점 소식은 남기고 나머지의 오래된 것부터 버린다', () => {
  const w = newWorld(1)
  w.news = []
  addNews(w, '전환점', undefined, true)
  for (let i = 0; i < 1600; i++) addNews(w, `n${i}`, 'transfer')
  expect(w.news).toHaveLength(1500)
  expect(w.news[0].text).toBe('전환점')
  expect(w.news[1].text).toBe('n101')
})
