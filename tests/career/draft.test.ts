import { entryFor, initialDraftOrder, slotBonusK } from '../../src/career/draft'
import { createWorld, startLevel, SAVE_VERSION } from '../../src/career/world'
import type { Player } from '../../src/sim/types'
import { TEAMS, type Nationality } from '../../src/data/teams'
import { fromJson, toJson } from '../../src/save'
import { hitterInput, newWorld, pitcherInput } from './fixtures'

const base = newWorld(1)
const player = (nationality: Nationality, age: number, rating?: number): Player => {
  const p = { ...base.players[base.me.playerId], nationality, age }
  if (rating !== undefined) p.bat = { contact: rating, power: rating, eye: rating, speed: rating, fielding: rating, arm: rating }
  return p
}
const entry = (nat: Nationality, age: number, rating?: number) => entryFor(player(nat, age, rating), startLevel(age))

test('slotBonusK: 기준점과 단조 감소', () => {
  expect([1, 30, 600].map(slotBonusK)).toEqual([10_500, 3_100, 150])
  for (let n = 2; n <= 600; n++) expect(slotBonusK(n)).toBeLessThanOrEqual(slotBonusK(n - 1))
})
test('entryFor: 국적·나이에 따라 드래프트·국제 계약·자유 입단', () => {
  const d = entry('USA', 19)
  expect(d.kind).toBe('draft')
  expect(d.pick).toBeGreaterThanOrEqual(1); expect(d.pick).toBeLessThanOrEqual(600)
  expect(d.round).toBe(Math.ceil(d.pick / 30)); expect(d.bonusK).toBe(slotBonusK(d.pick))
  const i = entry('KOR', 19)
  expect(i).toMatchObject({ kind: 'intl', round: 0, pick: 0 })
  expect(i.bonusK).toBeGreaterThanOrEqual(10); expect(i.bonusK).toBeLessThanOrEqual(5000)
  for (const [nat, age] of [['USA', 17], ['USA', 23], ['KOR', 25], ['KOR', 40]] as const)
    expect(entry(nat, age), `${nat} ${age}`).toEqual({ kind: 'free', round: 0, pick: 0, bonusK: 0 })
})
test('entryFor: 나이 경계와 극단 능력치', () => {
  for (const age of [18, 22]) {
    expect(entry('USA', age, 99).pick).toBe(1)
    expect(entry('USA', age, 1).pick).toBe(600)
  }
  expect(entry('KOR', 16, 99).bonusK).toBe(5000)
  expect(entry('KOR', 23, 1).bonusK).toBe(10)
  expect(entry('KOR', 24).kind).toBe('intl')
})
test('initialDraftOrder: 30팀이 한 번씩, 시드로 정해진다', () => {
  const order = initialDraftOrder(3)
  expect([...order].sort()).toEqual(TEAMS.map(t => t.id).sort())
  expect(initialDraftOrder(3)).toEqual(order); expect(initialDraftOrder(4)).not.toEqual(order)
})
test('createWorld: 드래프트 지명 팀·계약금·소식', () => {
  for (const patch of [{ nationality: 'USA' as const }, { ...pitcherInput, nationality: 'USA' as const }]) {
    const w = createWorld({ seed: 5, me: { ...hitterInput, ...patch } })
    const { entry: e, agent, teamId, earningsK } = w.me
    expect(e.kind).toBe('draft')
    expect(w.draftOrder).toHaveLength(30); expect(new Set(w.draftOrder).size).toBe(30)
    expect(teamId).toBe(w.draftOrder[(e.pick - 1) % 30])
    expect(earningsK).toBe(Math.round(e.bonusK * (1 - agent.feePct / 100)))
    expect(w.news[0].text).toContain(`전체 ${e.pick}순위(${e.round}라운드)로 지명되어 입단했습니다`)
  }
})
test('createWorld: 국제 계약과 자유 입단', () => {
  const intl = newWorld(1)
  expect(intl.me.entry.kind).toBe('intl')
  expect(intl.me.earningsK).toBe(Math.round(intl.me.entry.bonusK * (1 - intl.me.agent.feePct / 100)))
  expect(intl.news[0].text).toContain('국제 계약을 맺고 입단했습니다')
  const free = newWorld(1, { age: 30 })
  expect(free.me.entry.kind).toBe('free'); expect(free.me.earningsK).toBe(0)
  expect(free.news[0].text).toContain('입단했습니다')
})
test('저장: 버전 7은 호환 안 됨, me.entry·draftOrder가 없으면 invalid', () => {
  expect(SAVE_VERSION).toBe(8)
  const obj = JSON.parse(toJson(newWorld(1)))
  expect(fromJson(JSON.stringify(obj)).ok).toBe(true)
  expect(fromJson(JSON.stringify({ ...obj, version: 7 }))).toEqual({ ok: false, reason: 'version' })
  expect(fromJson(JSON.stringify({ ...obj, me: { ...obj.me, entry: undefined } }))).toEqual({ ok: false, reason: 'invalid' })
  expect(fromJson(JSON.stringify({ ...obj, draftOrder: {} }))).toEqual({ ok: false, reason: 'invalid' })
})
