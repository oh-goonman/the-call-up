import type { LineupCtx } from '../../src/career/decisions'
import { parseLineup } from '../../src/npc/schemas'
import { applyManagerCall, buildSide, buildSideFrom, managerOptions, restoreSide, snapshotSide, REST_FATIGUE, type ManagerCall } from '../../src/career/lineup'
import { playDay } from '../../src/career/day'
import { clubKey, type World } from '../../src/career/world'
import { canPlayAt, simulateGame } from '../../src/sim/game'
import { validatePlan } from '../../src/sim/plan'
import { createRng } from '../../src/sim/rng'
import { indoor } from '../sim/fixtures'
import { DECLINED_BENCH_EVERY } from '../../src/career/rules'
import { newWorld } from './fixtures'

const ids = (w: World, team: string, level = 'MLB' as const) => w.clubs[clubKey(team, level)]
const hurt = (w: World, id: string, daysLeft = 10) => {
  w.status[id].injury = { name: '테스트', daysLeft, spec: { name: '테스트', severity: 'minor', minDays: 1, maxDays: 20 } }
}
const hitters = (w: World, team: string) => ids(w, team).filter(id => w.players[id].position !== 'P')
const pitchers = (w: World, team: string) => ids(w, team).filter(id => w.players[id].position === 'P')

function checkSide(w: World, team: string, day = 0) {
  const side = buildSide(w, team, 'MLB', day)
  expect(side.lineup).toHaveLength(9)
  expect(new Set(side.lineup.map(s => s.player.id)).size).toBe(9)
  expect(new Set(side.lineup.map(s => s.position)).size).toBe(9)
  expect(side.startingPitcher.position).toBe('P')
  return side
}

test('건강한 구단: 9명, 모두 가능 포지션, 선발은 로테이션 안, validatePlan 통과', () => {
  const w = newWorld(2)
  const side = checkSide(w, 'LAD')
  for (const s of side.lineup) expect(s.position === 'C' ? canPlayAt(s.player, 'C') : canPlayAt(s.player, s.position)).toBe(true)
  const rotation = pitchers(w, 'LAD').sort((a, b) => w.players[b].pitch!.stamina - w.players[a].pitch!.stamina).slice(0, 5)
  expect(rotation).toContain(side.startingPitcher.id)
  const roster = { lineupIds: side.lineup.map(s => s.player.id), benchIds: side.bench.map(p => p.id), availableRelieverIds: side.bullpen.map(p => p.id) }
  expect(validatePlan(side.plan, roster)).not.toBeNull()
  expect(side.bullpen.length).toBeLessThanOrEqual(9)
})
test('(RF1) 포수가 모두 부상이어도 9명 라인업이 만들어지고 C 자리가 채워진다', () => {
  const w = newWorld(1)
  for (const id of hitters(w, 'LAD')) if (w.players[id].position === 'C') hurt(w, id)
  const side = checkSide(w, 'LAD')
  expect(side.lineup.some(s => s.position === 'C')).toBe(true)
  expect(side.lineup.every(s => !w.status[s.player.id].injury)).toBe(true)
})
test('(RF1) 투수가 모두 부상이어도 선발 1명이 정해진다', () => {
  const w = newWorld(1)
  pitchers(w, 'LAD').forEach((id, i) => hurt(w, id, 5 + i))
  const side = checkSide(w, 'LAD')
  expect(side.startingPitcher.id).toBe(pitchers(w, 'LAD').reduce((a, b) => (w.status[b].injury!.daysLeft < w.status[a].injury!.daysLeft ? b : a)))
  expect(side.bullpen).toEqual([])
})
test('(RF1) 야수가 9명 미만으로 건강해도 부상자로 채워 9명', () => {
  const w = newWorld(1)
  hitters(w, 'LAD').slice(0, 8).forEach(id => hurt(w, id))
  expect(checkSide(w, 'LAD').lineup).toHaveLength(9)
})
test('(RF1) 피로 90 이상 선수는 다른 선수가 있으면 제외된다', () => {
  const w = newWorld(1)
  const first = checkSide(w, 'LAD').lineup[0].player.id
  w.status[first].fatigue = REST_FATIGUE
  expect(checkSide(w, 'LAD').lineup.map(s => s.player.id)).not.toContain(first)
})
test('연속 10일 로테이션: 선발이 5명을 돌아가며 나오고 4일 안에 같은 선수가 나오지 않는다', () => {
  const w = newWorld(1)
  const starters: string[] = []
  for (let day = 0; day < 10; day++) {
    const side = buildSide(w, 'LAD', 'MLB', day), s = side.startingPitcher.id
    if (side.plan.openerId === s) { starters.push(''); continue } // 오프너 성향의 구단은 가끔 오프너가 선발 자리를 맡는다(그날 로테이션은 한 칸 미뤄진다)
    starters.push(s); w.status[s].availableFromDay = day + 5; w.status[s].lastStartDay = day
  }
  expect(new Set(starters.filter(Boolean)).size).toBe(5)
  for (let i = 0; i < 10; i++) for (let j = i + 1; j < Math.min(i + 5, 10); j++) if (starters[i]) expect(starters[i]).not.toBe(starters[j])
})
test('buildSide 결과로 경기를 시뮬레이션해도 끝난다(부상 다수여도)', () => {
  const w = newWorld(1)
  for (const team of ['LAD', 'SF']) {
    hitters(w, team).slice(0, 6).forEach(id => hurt(w, id)); pitchers(w, team).slice(0, 8).forEach(id => hurt(w, id))
  }
  const r = createRng(3)
  for (let i = 0; i < 20; i++) {
    const g = simulateGame({ home: buildSide(w, 'LAD', 'MLB', i), away: buildSide(w, 'SF', 'MLB', i), weather: indoor, postseason: false }, r)
    expect(g.homeRuns).not.toBe(g.awayRuns)
  }
})
test('내 선수가 포지션 최고이고 건강하면 선발 라인업에 있다', () => {
  const w = newWorld(1)
  const me = w.players[w.me.playerId]
  w.players[me.id] = { ...me, bat: { contact: 99, power: 99, eye: 99, speed: 99, fielding: 99, arm: 99 } }
  const side = buildSide(w, w.me.teamId, w.me.level, 0)
  expect(side.lineup.map(s => s.player.id)).toContain(me.id)
})
test('buildSideFrom: 임의의 선수 목록(올스타 등)으로도 만들 수 있다', () => {
  const w = newWorld(1)
  const side = buildSideFrom(w, [...ids(w, 'LAD'), ...ids(w, 'SF')], 'ALL', 0)
  expect(side.lineup).toHaveLength(9); expect(side.teamId).toBe('ALL')
})

// ---- 감독 결정 적용
const call = (over: Partial<ManagerCall> = {}): ManagerCall => ({ swaps: [], order: null, starterId: null, plan: null, ...over })
const setup = () => { const w = newWorld(1); return { w, side: buildSide(w, 'LAD', 'MLB', 0) } }
type Side = ReturnType<typeof buildSide>
/** 벤치 선수가 대신 들어갈 수 있는 선발 자리 */
const validSwap = (side: Side) => {
  for (const s of side.lineup) { const p = side.bench.find(x => canPlayAt(x, s.position)); if (p) return { outId: s.player.id, inId: p.id } }
  throw new Error('교체 후보 없음')
}

test('감독 결정이 비어 있으면 규칙 side와 같다', () => {
  const { w, side } = setup()
  expect(applyManagerCall(w, side, 0, call())).toEqual(side)
})
test('교체: 가능 포지션인 벤치 선수만', () => {
  const { w, side } = setup()
  const swap = validSwap(side)
  const got = applyManagerCall(w, side, 0, call({ swaps: [swap] }))
  const pos = side.lineup.find(s => s.player.id === swap.outId)!.position
  expect(got.lineup.find(s => s.player.id === swap.inId)!.position).toBe(pos)
  expect(got.bench.map(p => p.id)).toContain(swap.outId)
  expect(got.bench.map(p => p.id)).not.toContain(swap.inId)
  const unable = side.lineup.flatMap(s => side.bench.filter(p => !canPlayAt(p, s.position)).map(p => ({ outId: s.player.id, inId: p.id })))[0]
  expect(unable).toBeDefined()
  for (const bad of [[unable], [{ outId: swap.outId, inId: 'nobody' }], [{ outId: 'nobody', inId: swap.inId }], [swap, swap], [swap, { outId: swap.outId, inId: 'nobody' }]])
    expect(applyManagerCall(w, side, 0, call({ swaps: bad })).lineup).toEqual(side.lineup)
})
test('교체: 부상자·피로 90 이상은 못 넣는다', () => {
  for (const spoil of [(w: World, id: string) => hurt(w, id), (w: World, id: string) => { w.status[id].fatigue = REST_FATIGUE }]) {
    const { w, side } = setup()
    const swap = validSwap(side)
    spoil(w, swap.inId)
    expect(managerOptions(w, side, 0).benchIds).not.toContain(swap.inId)
    expect(applyManagerCall(w, side, 0, call({ swaps: [swap] })).lineup).toEqual(side.lineup)
  }
})
test('교체: 쉬는 날의 내 선수는 못 넣는다', () => {
  const w = newWorld(1)
  w.me.bench = { year: w.year, club: clubKey(w.me.teamId, w.me.level) }
  w.players[w.me.playerId].bat = { contact: 99, power: 99, eye: 99, speed: 99, fielding: 99, arm: 99 }
  const day = DECLINED_BENCH_EVERY
  const side = buildSide(w, w.me.teamId, w.me.level, day)
  expect(side.bench.map(p => p.id)).toContain(w.me.playerId)
  expect(managerOptions(w, side, day).benchIds).not.toContain(w.me.playerId)
  const me = w.players[w.me.playerId]
  const out = side.lineup.find(s => canPlayAt(me, s.position))!
  expect(applyManagerCall(w, side, day, call({ swaps: [{ outId: out.player.id, inId: me.id }] })).lineup).toEqual(side.lineup)
})
test('선발: 쉰 로테이션 투수만', () => {
  const { w, side } = setup()
  const other = managerOptions(w, side, 0).starterIds.find(id => id !== side.startingPitcher.id)!
  expect(applyManagerCall(w, side, 0, call({ starterId: other })).startingPitcher.id).toBe(other)
  expect(applyManagerCall(w, side, 0, call({ starterId: side.bullpen[0].id })).startingPitcher).toBe(side.startingPitcher)
  w.status[other].availableFromDay = 1
  expect(managerOptions(w, side, 0).starterIds).not.toContain(other)
  expect(applyManagerCall(w, side, 0, call({ starterId: other })).startingPitcher).toBe(side.startingPitcher)
})
test('계획: 검증을 통과하면 그대로, 아니면 기본 계획', () => {
  const { w, side } = setup()
  const order = side.lineup.map(s => s.player.id).reverse()
  expect(applyManagerCall(w, side, 0, call({ plan: { ...side.plan, stealAggression: 90 } })).plan.stealAggression).toBe(90)
  const bad = applyManagerCall(w, side, 0, call({ plan: { ...side.plan, starterPitchLimit: 200 }, order }))
  expect(bad.plan.starterPitchLimit).toBe(side.plan.starterPitchLimit)
  expect(bad.lineup.map(s => s.player.id)).toEqual(order)
})
test('playDay: 감독 결정은 내 팀 경기에만 적용되고, 빈 결정은 결과가 같다', () => {
  const run = (c?: ManagerCall) => { const w = newWorld(1); for (let i = 0; i < 10; i++) playDay(w, { call: c }); return JSON.stringify({ s: w.stats, st: w.standings, r: w.rngState }) }
  expect(run(call())).toBe(run())
  expect(run(call({ plan: { stealAggression: 'x' } }))).toBe(run())
})

test('계획: 교체한 LLM 답(들어간 선수까지 대타 목록, 마무리를 필승조에도)은 정리해서 살린다', () => {
  const { w, side } = setup()
  const swap = validSwap(side)
  const options = managerOptions(w, side, 0)
  const [closer, ...others] = side.bullpen.map(p => p.id)
  const benchIds = options.benchIds
  const ctx = {
    order: side.lineup.map(s => ({ id: s.player.id })), bench: benchIds.map(id => ({ id })),
    starters: options.starterIds.map(id => ({ id })), relievers: side.bullpen.map(p => ({ id: p.id })),
  } as unknown as LineupCtx
  const answer = {
    swaps: [swap], order: side.lineup.map(s => s.player.id === swap.outId ? swap.inId : s.player.id),
    starterId: side.startingPitcher.id, line: 'x',
    plan: {
      stealAggression: 77, buntPolicy: 'none', buntBatterIds: [swap.outId], hitAndRunAggression: 10,
      starterPitchLimit: 90, starterRunLimit: 4, closerId: closer,
      setupIds: [closer, others[0], others[0]], longReliefIds: [closer, 'nobody'], bullpenOrder: [closer, ...others],
      pinch: { fromInning: 6, maxRunDiff: 2, hitterIds: benchIds, runnerIds: benchIds,
        defenseSubs: [{ outId: swap.outId, inId: benchIds[0] }, { outId: swap.inId, inId: swap.inId }] },
    },
  }
  const before = structuredClone(answer.plan)
  const parsed = parseLineup(ctx)(answer)!
  const got = applyManagerCall(w, side, 0, parsed)
  expect(got.plan.stealAggression).toBe(77)
  expect(got.plan.buntBatterIds).toEqual([])
  expect(got.plan.setupIds).toEqual([others[0]])
  expect(got.plan.longReliefIds).toEqual([])
  expect(got.plan.pinch.hitterIds).toEqual(benchIds.filter(id => id !== swap.inId))
  expect(got.plan.pinch.defenseSubs).toEqual([])
  expect(parsed.plan).toEqual(before)
  expect(applyManagerCall(w, side, 0, call({ plan: { ...parsed.plan as object, closerId: 'nobody' } })).plan.closerId).toBeNull()
})
test('계획: 모양이 깨진 값은 던지지 않고 기본 계획', () => {
  const { w, side } = setup()
  const p = { ...side.plan, stealAggression: 90 }
  for (const plan of [null, 'x', [], {}, { ...p, pinch: null }, { ...p, setupIds: 'a' }, { ...p, bullpenOrder: [null] }, { ...p, closerId: 5 },
    { ...p, pinch: { ...p.pinch, hitterIds: [null] } }, { ...p, pinch: { ...p.pinch, defenseSubs: [null] } }, { ...p, pinch: { ...p.pinch, defenseSubs: 'a' } }])
    expect(applyManagerCall(w, side, 0, call({ plan })).plan).toEqual(side.plan)
})

// ---- 라인업 사본
test('snapshotSide → restoreSide는 같은 라인업을 돌려준다', () => {
  const { w, side } = setup()
  const got = restoreSide(w, JSON.parse(JSON.stringify(snapshotSide(side))))!
  expect(got).toEqual(side)
})
test('restoreSide: 클럽에 없는 선수가 있으면 null', () => {
  const { w, side } = setup()
  const s = snapshotSide(side)
  expect(restoreSide(w, { ...s, benchIds: [...s.benchIds, 'nobody'] })).toBeNull()
  expect(restoreSide(w, { ...s, benchIds: [...s.benchIds, ids(w, 'SF')[0]] })).toBeNull()
  expect(restoreSide(w, { ...s, teamId: 'SF' })).toBeNull()
})
