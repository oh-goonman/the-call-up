import { stepDay, todaysGame } from '../../src/career/career'
import { ruleDecisions } from '../../src/career/decisions'
import { absDay } from '../../src/career/form'
import { applyManagerCall, buildSide, buildSideFrom, managerOptions, nextGameDay, addUsage, type ManagerCall } from '../../src/career/lineup'
import { addBoost, pruneEffects } from '../../src/career/training'
import { clubKey, type World } from '../../src/career/world'
import { newWorld, pitcherInput } from './fixtures'

const DAY = 1 // 연습 포지션·거절 벤치와 겹치지 않는 날
const myClub = (w: World) => w.clubs[clubKey(w.me.teamId, w.me.level)]
const side = (w: World, day = DAY) => buildSide(w, w.me.teamId, w.me.level, day)
const slot = (w: World, day = DAY) => side(w, day).lineup.findIndex(s => s.player.id === w.me.playerId)
const hurt = (w: World) => { w.status[w.me.playerId].injury = { name: 't', daysLeft: 9, spec: { name: 't', severity: 'minor', minDays: 2, maxDays: 10 } } }
const stud = (w: World) => { const p = w.players[w.me.playerId]; for (const k of Object.keys(p.bat) as (keyof typeof p.bat)[]) p.bat[k] = 99 }
const scrub = (w: World) => {
  const p = w.players[w.me.playerId]
  for (const k of Object.keys(p.bat) as (keyof typeof p.bat)[]) p.bat[k] = 1
}
const ace = (w: World) => { const p = w.players[w.me.playerId]; p.pitch!.stamina = 99 }
const call = (patch: Partial<ManagerCall>): ManagerCall => ({ swaps: [], order: null, starterId: null, plan: null, ...patch })

test('sit: 그날만 타자가 라인업에서 빠진다', () => {
  const w = newWorld(1); stud(w)
  expect(slot(w)).toBeGreaterThanOrEqual(0)
  addUsage(w, { sit: [absDay(w, DAY)] })
  expect(slot(w)).toBe(-1)
  expect(managerOptions(w, side(w), DAY).benchIds).not.toContain(w.me.playerId)
  expect(slot(w, DAY + 1)).toBeGreaterThanOrEqual(0)
})
test('sit: 투수는 그날 선발이 아니다', () => {
  const w = newWorld(1, pitcherInput); ace(w)
  expect(side(w).startingPitcher.id).toBe(w.me.playerId)
  addUsage(w, { sit: [absDay(w, DAY)] })
  const s = side(w)
  expect(s.startingPitcher.id).not.toBe(w.me.playerId)
  expect(s.bullpen.map(p => p.id)).not.toContain(w.me.playerId)
  expect(managerOptions(w, s, DAY).starterIds).not.toContain(w.me.playerId)
  expect(side(w, DAY + 1).startingPitcher.id).toBe(w.me.playerId)
})
test('start: 피로가 높고 실력이 낮아도 타자가 선발에 든다', () => {
  const w = newWorld(1); scrub(w); w.status[w.me.playerId].fatigue = 100
  expect(slot(w)).toBe(-1)
  addUsage(w, { start: absDay(w, DAY) })
  const s = side(w), mine = s.lineup.find(x => x.player.id === w.me.playerId)!
  expect(mine).toBeDefined()
  expect(new Set(s.lineup.map(x => x.player.id)).size).toBe(9)
  expect(s.bench.map(p => p.id)).not.toContain(w.me.playerId)
  // 감독도 빼지 못한다
  const inId = managerOptions(w, s, DAY).benchIds.find(id => w.players[id].posSkill?.[mine.position as 'SS'] !== undefined)!
  const final = applyManagerCall(w, s, DAY, call({ swaps: [{ outId: w.me.playerId, inId }] }))
  expect(final.lineup.map(x => x.player.id)).toContain(w.me.playerId)
  expect(slot(w, DAY + 1)).toBe(-1)
})
test('start: 부상이면 무시', () => {
  const w = newWorld(1); scrub(w); hurt(w)
  addUsage(w, { start: absDay(w, DAY) })
  expect(slot(w)).toBe(-1)
})
test('start: 투수는 쉬는 날이 지났으면 선발', () => {
  const w = newWorld(1, pitcherInput); w.players[w.me.playerId].pitch!.stamina = 1
  expect(side(w).startingPitcher.id).not.toBe(w.me.playerId)
  addUsage(w, { start: absDay(w, DAY) })
  const s = side(w)
  expect(s.startingPitcher.id).toBe(w.me.playerId)
  expect(s.bullpen.map(p => p.id)).not.toContain(w.me.playerId)
  expect(managerOptions(w, s, DAY).starterIds).toEqual([w.me.playerId])
  w.status[w.me.playerId].availableFromDay = DAY + 1
  expect(side(w).startingPitcher.id).not.toBe(w.me.playerId)
  w.status[w.me.playerId].availableFromDay = 0; hurt(w)
  expect(side(w).startingPitcher.id).not.toBe(w.me.playerId)
})
test('감독의 선발 후보는 불펜과 겹치지 않는다', () => {
  function run(make: (d: number) => Parameters<typeof addUsage>[1], resting = false) {
    const w = newWorld(1, pitcherInput); ace(w)
    if (resting) w.status[w.me.playerId].availableFromDay = DAY + 1
    addUsage(w, make(absDay(w, DAY)))
    const s = side(w), bullpen = s.bullpen.map(p => p.id)
    expect(managerOptions(w, s, DAY).starterIds.filter(id => bullpen.includes(id))).toEqual([])
  }
  run(d => ({ sit: [d] }))
  run(d => ({ start: d, pen: d }), true)
  run(d => ({ pen: d }))
})
test('addUsage: 나중 대답이 이긴다(start와 pen은 서로 지운다)', () => {
  const w = newWorld(1), d = absDay(w, DAY)
  addUsage(w, { start: d, sit: [d] }); addUsage(w, { pen: d })
  expect(w.me.usage).toMatchObject({ pen: d, sit: [d] }); expect(w.me.usage!.start).toBeUndefined()
  addUsage(w, { start: d })
  expect(w.me.usage).toMatchObject({ start: d, sit: [d] }); expect(w.me.usage!.pen).toBeUndefined()
})
test('order: 3칸 뒤로, 맨 앞·맨 뒤에서 넘치지 않는다', () => {
  const w = newWorld(1); stud(w)
  const base = side(w).lineup.map(s => s.player.id), at = base.indexOf(w.me.playerId)
  const shift = (delta: number) => { addUsage(w, { order: { delta, until: absDay(w, DAY) } }); return side(w).lineup.map(s => s.player.id) }
  const moved = shift(3)
  expect(moved.indexOf(w.me.playerId)).toBe(Math.min(8, at + 3))
  expect(moved.filter(id => id !== w.me.playerId)).toEqual(base.filter(id => id !== w.me.playerId))
  expect(shift(20).indexOf(w.me.playerId)).toBe(8)
  expect(shift(-20).indexOf(w.me.playerId)).toBe(0)
  // 감독이 타순을 다시 짜도 내 자리는 그대로
  const s = side(w), order = s.lineup.map(x => x.player.id).reverse()
  const final = applyManagerCall(w, s, DAY, call({ order }))
  expect(final.lineup.map(x => x.player.id).indexOf(w.me.playerId)).toBe(0)
  expect(slot(w, DAY + 1)).toBe(at)
})
test('pen: 투수가 로테이션에서 빠져 불펜에 있다', () => {
  const w = newWorld(1, pitcherInput); ace(w)
  addUsage(w, { pen: absDay(w, DAY) })
  const s = side(w)
  expect(s.startingPitcher.id).not.toBe(w.me.playerId)
  expect(s.bullpen.map(p => p.id)).toContain(w.me.playerId) // 능력이 낮아도 남는다
  expect(managerOptions(w, s, DAY).starterIds).not.toContain(w.me.playerId)
  expect(side(w, DAY + 1).startingPitcher.id).toBe(w.me.playerId)
})
test('기간이 지난 효과는 쓰이지 않고 pruneEffects가 지운다', () => {
  const w = newWorld(1); stud(w)
  const base = JSON.stringify(side(w))
  w.dayIndex = DAY
  addUsage(w, { sit: [absDay(w, 0)], start: absDay(w, 0), order: { delta: 3, until: absDay(w, 0) }, pen: absDay(w, 0) })
  addBoost(w, { rating: 'all', mult: 2, until: absDay(w, 0) })
  addBoost(w, { rating: 'eye', mult: 2, until: absDay(w) })
  expect(JSON.stringify(side(w))).toBe(base)
  pruneEffects(w)
  expect(w.me.usage).toBeUndefined()
  expect(w.me.boosts).toEqual([{ rating: 'eye', mult: 2, until: absDay(w) }])
  addUsage(w, { sit: [absDay(w, 0), absDay(w, 5)] }); addUsage(w, { sit: [absDay(w, 5), absDay(w, 6)] })
  pruneEffects(w)
  expect(w.me.usage!.sit).toEqual([absDay(w, 5), absDay(w, 6)])
})
test('다른 팀 라인업은 그대로', () => {
  const w = newWorld(1)
  const other = w.me.teamId === 'LAD' ? 'NYY' : 'LAD'
  const ids = w.clubs[clubKey(other, 'MLB')]
  const before = JSON.stringify([buildSideFrom(w, ids, other, DAY), buildSideFrom(w, myClub(w), 'NL', DAY)])
  addUsage(w, { sit: [absDay(w, DAY)], start: absDay(w, DAY), order: { delta: 3, until: absDay(w, DAY) } })
  expect(JSON.stringify([buildSideFrom(w, ids, other, DAY), buildSideFrom(w, myClub(w), 'NL', DAY)])).toBe(before)
})
test('팀이 바뀌면 usage가 지워진다', () => {
  const w = newWorld(1)
  addUsage(w, { start: absDay(w, 100) })
  pruneEffects(w)
  expect(w.me.usage).toBeDefined()
  w.me.level = w.me.level === 'MLB' ? 'AAA' : 'MLB'
  pruneEffects(w)
  expect(w.me.usage).toBeUndefined()
})
test('stepDay 끝에서 지난 효과를 지운다', async () => {
  const w = newWorld(1)
  addUsage(w, { sit: [absDay(w)] })
  await stepDay(w, { kind: 'rest' }, ruleDecisions, { fast: true })
  expect(w.me.usage).toBeUndefined()
})
test('nextGameDay: 경기 없는 날을 건너뛴다', () => {
  const w = newWorld(1)
  const first = nextGameDay(w)
  for (let d = 0; d < first; d++) { w.dayIndex = d; expect(todaysGame(w)).toBeNull() }
  w.dayIndex = first; expect(todaysGame(w)).not.toBeNull()
  expect(nextGameDay(w)).toBe(first)
  const off = w.schedule.findIndex((_, d) => { w.dayIndex = d; return d > first && !todaysGame(w) })
  w.dayIndex = off
  const next = nextGameDay(w)
  expect(next).toBeGreaterThan(off)
  w.makeups[off] = [{ level: w.me.level, home: w.me.teamId, away: 'XXX' }]
  expect(nextGameDay(w)).toBe(off)
  w.dayIndex = w.schedule.length
  expect(nextGameDay(w)).toBe(w.schedule.length + 1)
  w.phase = 'postseason' // 시리즈 경기는 오늘
  expect(nextGameDay(w)).toBe(w.schedule.length)
})
