import { createMyPlayer } from '../../src/career/generate'
import { createRng } from '../../src/sim/rng'
import { entryFor, initialDraftOrder, runAmateurDraft, runIntlSigning, slotBonusK } from '../../src/career/draft'
import { overall } from '../../src/career/overall'
import { rosterProblems } from '../../src/career/roster'
import { clubKey, createWorld, emptyStat, startLevel, SAVE_VERSION, type World } from '../../src/career/world'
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
  expect(SAVE_VERSION).toBe(10)
  const obj = JSON.parse(toJson(newWorld(1)))
  expect(fromJson(JSON.stringify(obj)).ok).toBe(true)
  expect(fromJson(JSON.stringify({ ...obj, version: 7 }))).toEqual({ ok: false, reason: 'version' })
  expect(fromJson(JSON.stringify({ ...obj, me: { ...obj.me, entry: undefined } }))).toEqual({ ok: false, reason: 'invalid' })
  expect(fromJson(JSON.stringify({ ...obj, draftOrder: {} }))).toEqual({ ok: false, reason: 'invalid' })
})

const rokPositions = (w: World) => TEAMS.map(t => w.clubs[clubKey(t.id, 'ROK')].map(id => w.players[id].position).sort())
const intake = (w: World) => ({ draft: runAmateurDraft(w), intl: runIntlSigning(w) })

test('드래프트 뒤 rosterProblems [], 구단별 ROK 포지션 구성과 전체 선수 수 불변', () => {
  const w = newWorld(1), before = rokPositions(w), count = Object.keys(w.players).length
  const { draft, intl } = intake(w)
  expect([draft.length, intl.length]).toEqual([600, 150])
  expect(draft.map(d => d.pick)).toEqual(Array.from({ length: 600 }, (_, i) => i + 1))
  expect(draft.slice(0, 60).map(d => d.teamId)).toEqual([...w.draftOrder, ...w.draftOrder])
  expect(rosterProblems(w)).toEqual([])
  expect(rokPositions(w)).toEqual(before)
  expect(Object.keys(w.players)).toHaveLength(count)
  expect(Object.keys(w.status)).toHaveLength(count)
})
test('내 선수가 ROK 꼴찌여도 남고, 40인·IL·웨이버·pendingTrade 상대도 남는다', () => {
  const w = newWorld(1), myId = w.me.playerId, teamId = w.me.teamId, rok = w.clubs[clubKey(teamId, 'ROK')]
  // 내 선수(A)를 같은 포지션의 ROK 선수와 맞바꾼다
  const mine = w.clubs[clubKey(teamId, w.me.level)], other = rok.findIndex(id => w.players[id].position === w.players[myId].position)
  mine[mine.indexOf(myId)] = rok[other]; rok[other] = myId
  const [forty, il, waived, swapped] = rok.filter(id => id !== myId)
  const keep = [myId, forty, il, waived, swapped]
  for (const id of keep) {
    const p = w.players[id]
    for (const r of [p.bat, p.pitch]) if (r) for (const k of Object.keys(r)) (r as Record<string, number>)[k] = 1
  }
  w.forty[teamId][w.forty[teamId].length - 1] = forty
  w.status[il].il = { sinceDay: 0, minDays: 10, long: false }
  w.waivers.push({ id: waived, teamId, sinceDay: 0 })
  w.me.pendingTrade = { to: TEAMS.find(t => t.id !== teamId)!.id, swapped }
  intake(w)
  for (const id of keep) { expect(w.players[id]).toBeDefined(); expect(w.clubs[clubKey(teamId, 'ROK')]).toContain(id) }
})
test('삭제된 선수의 올 시즌 기록은 기본 정보와 함께 남아 시즌 말에 보관소로 간다', () => {
  const w = newWorld(1)
  for (const id of Object.keys(w.players)) w.stats[id] = emptyStat()
  intake(w)
  const orphans = Object.keys(w.stats).filter(id => !w.players[id])
  expect(orphans.length).toBeGreaterThan(0)
  expect(orphans.every(id => w.departed?.[id])).toBe(true)
})
test('1순위 신인 평균이 20라운드 신인 평균보다 높다', () => {
  const w = newWorld(1), draft = runAmateurDraft(w)
  const mean = (xs: typeof draft) => xs.reduce((s, d) => s + overall(w.players[d.id]), 0) / xs.length
  expect(mean(draft.slice(0, 30))).toBeGreaterThan(mean(draft.slice(-30)) + 5)
  for (const d of draft) {
    const p = w.players[d.id]
    expect(['USA', 'CAN', 'PUR']).toContain(p.nationality); expect(p.age).toBeGreaterThanOrEqual(18); expect(p.age).toBeLessThanOrEqual(22)
  }
})
test('같은 world 복제 두 번 → 같은 결과, world.rngState 불변', () => {
  const a = newWorld(1), b = newWorld(1), state = a.rngState
  expect(intake(a)).toEqual(intake(b))
  expect(a.players).toEqual(b.players); expect(a.clubs).toEqual(b.clubs)
  expect(a.rngState).toBe(state)
})
test('새 선수 이름이 겹치지 않는다', () => {
  const w = newWorld(1), old = new Set(Object.values(w.players).map(p => p.name))
  const { draft, intl } = intake(w)
  const names = Object.values(w.players).map(p => p.name)
  expect(new Set(names).size).toBe(names.length)
  // 드래프트 신인은 반입 전 어느 선수의 이름도 쓰지 않는다(국제 계약은 드래프트로 빠진 선수 이름을 다시 쓸 수 있다)
  expect(draft.map(d => w.players[d.id]).filter(p => p && old.has(p.name))).toEqual([])
  expect(intl.length).toBe(150)
})
test('국제 계약: 팀당 5명, USA 없음, 16~18세', () => {
  const w = newWorld(1), intl = runIntlSigning(w)
  for (const t of TEAMS) expect(intl.filter(x => x.teamId === t.id)).toHaveLength(5)
  for (const x of intl) {
    const p = w.players[x.id]
    expect(p.nationality).not.toBe('USA'); expect(p.age).toBeGreaterThanOrEqual(16); expect(p.age).toBeLessThanOrEqual(18)
  }
})
test('능력치를 다시 뽑아도 계약금은 비슷한 범위에 있다', () => {
  for (const nationality of ['KOR', 'USA'] as const) for (const me of [hitterInput, pitcherInput]) {
    const bonus = Array.from({ length: 400 }, (_, s) => entryFor(createMyPlayer(createRng(s + 1), { ...me, nationality }, 'A'), 'A').bonusK).sort((a, b) => a - b)
    expect(bonus[380] / bonus[20], `${nationality} ${me.position} 90%`).toBeLessThanOrEqual(2.5)
    expect(bonus[399] / bonus[0], `${nationality} ${me.position} 전체`).toBeLessThanOrEqual(8)
  }
})
