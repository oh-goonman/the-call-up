import { expect, test } from 'vitest'
import { askLineup, fastForward } from '../../src/career/career'
import { ruleDecisions } from '../../src/career/decisions'
import { buildSide, managerOptions, resting } from '../../src/career/lineup'
import { clubKey, type World } from '../../src/career/world'
import { newWorld } from './fixtures'

const club = (w: World) => w.clubs[clubKey(w.me.teamId, w.me.level)]
const mate = (w: World, catcher: boolean) => w.players[club(w).find(id => id !== w.me.playerId && w.players[id].position !== 'P' && (w.players[id].position === 'C') === catcher)!]
const share = (w: World, p = mate(w, false), f = 0) => {
  w.status[p.id].fatigue = f
  let n = 0
  for (let d = 0; d < 300; d++) n += Number(resting(w, club(w), p, d))
  return n / 300
}
const role = (w: World, r: 'core' | 'ready') => { w.me.role = { role: r, plan: 'play', year: w.year, teamId: w.me.teamId, level: w.me.level } }

test('피로가 60을 넘으면 쉴 확률이 오르고 90이면 반드시 쉰다', () => {
  const w = newWorld(1)
  expect(share(w, mate(w, false), 60)).toBe(0)
  expect(share(w, mate(w, false), 75)).toBeGreaterThan(0.4)
  expect(share(w, mate(w, false), 75)).toBeLessThan(0.6)
  expect(share(w, mate(w, false), 90)).toBe(1)
})
test('포수는 더 일찍, 전력 핵심인 내 선수는 더 늦게 쉰다', () => {
  const w = newWorld(1), me = w.players[w.me.playerId]
  expect(share(w, mate(w, true), 55)).toBeGreaterThan(0)
  role(w, 'ready'); expect(share(w, me, 70)).toBeGreaterThan(0)
  role(w, 'core'); expect(share(w, me, 75)).toBe(0); expect(share(w, me, 90)).toBe(1)
})
test('같은 날에는 같은 답이고, 쉬는 선수는 선발에도 감독의 교체 후보에도 없다. 면담에서 이유를 알려 준다', async () => {
  const w = newWorld(1), id = w.me.playerId
  w.status[id].fatigue = 75
  const day = [...Array(100).keys()].find(d => resting(w, club(w), w.players[id], d))!
  expect(resting(w, club(w), w.players[id], day)).toBe(true)
  const side = buildSide(w, w.me.teamId, w.me.level, day)
  expect(side.lineup.map(s => s.player.id)).not.toContain(id)
  expect(side.bench.map(p => p.id)).not.toContain(id) // 대타로도 나오지 않아야 쉰 것이다
  expect(managerOptions(w, side, day).benchIds).not.toContain(id)
  w.status[id].fatigue = 90
  while (!(await askLineup(w, ruleDecisions))) w.dayIndex++
  expect((await askLineup(w, ruleDecisions))!.event.text).toContain('피로')
})
test('빠르게 넘길 때 피로가 70 이상이면 훈련 대신 쉰다', async () => {
  const w = newWorld(1), st = w.status[w.me.playerId]
  w.me.routine = { gameDay: { kind: 'batting' }, offDay: { kind: 'batting' } }
  st.fatigue = 80
  await fastForward(w, 'nextGame', ruleDecisions)
  expect(st.fatigue).toBeLessThan(60) // 쉬지 않고 훈련했으면 80을 넘는다
})
