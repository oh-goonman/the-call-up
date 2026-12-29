import { applyManagerCall, buildSide, restoreSide, snapshotSide, REST_FATIGUE, type ManagerCall } from '../../../src/career/lineup'
import { clubKey, type World } from '../../../src/career/world'
import { simulateGame } from '../../../src/sim/game'
import { createRng } from '../../../src/sim/rng'
import { indoor } from '../../support/sim'
import { newWorld } from '../../support/career'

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
// ---- 감독 결정 적용
const call = (over: Partial<ManagerCall> = {}): ManagerCall => ({ swaps: [], order: null, starterId: null, plan: null, ...over })
const setup = () => { const w = newWorld(1); return { w, side: buildSide(w, 'LAD', 'MLB', 0) } }

test('계획: 검증을 통과하면 그대로, 아니면 기본 계획', () => {
  const { w, side } = setup()
  const ids = side.lineup.map(s => s.player.id), order = [...ids.slice(0, 2), ...ids.slice(2, 5).reverse(), ...ids.slice(5).reverse()] // 타자 보직 안에서 바꾼 타순
  expect(applyManagerCall(w, side, 0, call({ plan: { ...side.plan, stealAggression: 90 } })).plan.stealAggression).toBe(90)
  const bad = applyManagerCall(w, side, 0, call({ plan: { ...side.plan, starterPitchLimit: 200 }, order }))
  expect(bad.plan.starterPitchLimit).toBe(side.plan.starterPitchLimit)
  expect(bad.lineup.map(s => s.player.id)).toEqual(order)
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
