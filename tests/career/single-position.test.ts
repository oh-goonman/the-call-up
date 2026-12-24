import { POSITION_OFFER_GAP } from '../../src/career/rules'
import { expect, test } from 'vitest'
import { stepDay } from '../../src/career/career'
import { ruleDecisions } from '../../src/career/decisions'
import { positionCandidates, requestPosition, acceptCandidate } from '../../src/career/positions'
import { FIELD_POSITIONS } from '../../src/career/generate'
import { buildSide } from '../../src/career/lineup'
import { applyAction, gainPosSkill } from '../../src/career/training'
import { newWorld } from './fixtures'

test('내 선수는 고른 포지션만 80이고 나머지는 0이다', () => {
  const w = newWorld(1, { position: 'SS' }), skill = w.players[w.me.playerId].posSkill!
  for (const p of FIELD_POSITIONS) expect([p, skill[p]]).toEqual([p, p === 'SS' ? 80 : 0])
  const dh = newWorld(1, { position: 'DH' })
  expect(Object.values(dh.players[dh.me.playerId].posSkill!).every(v => v === 0)).toBe(true)
})

test('숙련도가 0이어도 인접 포지션은 권유·요청할 수 있다', () => {
  const w = newWorld(1, { position: 'SS' })
  const c = positionCandidates(w, w.me.playerId)
  expect(c.length).toBeGreaterThan(0)
  for (const x of c) expect(['2B', '3B']).toContain(x.position)
  w.phase = 'offseason'
  expect(requestPosition(w, w.me.playerId, 'expand', 'C').ok).toBe(false)
  expect(requestPosition(w, w.me.playerId, 'expand', '2B').ok).toBe(true)
})

const convert = () => {
  const w = newWorld(1, { position: 'SS', age: 23 }), me = w.players[w.me.playerId]
  acceptCandidate(w, me.id, { kind: 'change', position: 'CF', reason: 'blocked' }) // 유격수에게 먼 자리라 40에서 시작한다
  return { w, me }
}

test('포지션을 바꾸면 낮은 숙련도 40에서 시작해 연습 대상이 된다', () => {
  const { w, me } = convert()
  expect(me.posSkill!.CF).toBe(40)
  expect(w.status[me.id].practice).toEqual(['CF'])
})

test('익히는 중인 새 주 포지션에도 감독은 나를 선발로 세울 수 있다', () => {
  const { w, me } = convert()
  me.bat = { contact: 99, power: 99, eye: 99, speed: 99, fielding: 99, arm: 99 }
  const side = buildSide(w, w.me.teamId, w.me.level, 1)
  expect(side.lineup.find(s => s.player.id === me.id)?.position).toBe('CF')
})

test('새 포지션은 선발로 뛸 때마다 0.5, 수비 훈련마다 1.0씩 늘고 80까지만 경기로 는다', () => {
  const { w, me } = convert()
  applyAction(w, { kind: 'fielding' })
  expect(me.posSkill!.CF).toBe(41)
  gainPosSkill(w, 'CF', 0.5)
  expect(me.posSkill!.CF).toBe(41.5)
  for (let i = 0; i < 57; i++) gainPosSkill(w, 'CF', 0.5)
  expect([me.posSkill!.CF, w.status[me.id].practice]).toEqual([70, []])
})

test('선발로 나간 경기에서 그 자리의 숙련도가 오른다', async () => {
  const { w, me } = convert()
  me.bat = { contact: 99, power: 99, eye: 99, speed: 99, fielding: 99, arm: 99 }
  let starts = 0
  for (let i = 0; i < 20; i++) {
    const r = await stepDay(w, { kind: 'rest' }, ruleDecisions, { fast: true })
    for (const g of [r.report?.myGame, r.report?.myGame2]) if (g?.started && g.pos === 'CF') starts++
  }
  expect(starts).toBeGreaterThan(0)
  // 비로 멈췄다 이어하는 경기는 시작을 한 번만 센다(보고서에는 두 번 나온다)
  const gained = (me.posSkill!.CF - 40) / 0.5
  expect(gained).toBeGreaterThan(0)
  expect(gained).toBeLessThanOrEqual(starts)
  expect(starts - gained).toBeLessThanOrEqual(3)
})

test('AI 없이도 감독이 권유하고, 권유 간격 안에는 다시 권하지 않는다', async () => {
  const w = newWorld(1, { position: 'SS' })
  const offers: number[] = []
  for (let i = 0; i < 100; i++) {
    const r = await stepDay(w, { kind: 'rest' }, ruleDecisions, { fast: true })
    if (r.events.some(e => e.kind === 'positionOffer')) { offers.push(w.dayIndex); w.me.pendingOffer = null }
  }
  expect(offers.length).toBeGreaterThanOrEqual(2)
  for (let i = 1; i < offers.length; i++) expect(offers[i] - offers[i - 1]).toBeGreaterThanOrEqual(POSITION_OFFER_GAP)
})
