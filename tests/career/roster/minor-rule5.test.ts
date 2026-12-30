import { expect, test } from 'vitest'
import { LEVELS, TEAMS } from '../../../src/data/teams'
import { rebalanceOrg } from '../../../src/career/offseason'
import { protectProspects, rule5Eligible, runMinorRule5, runRule5 } from '../../../src/career/rule5'
import { RULE5_MINOR_PICKS, RULE5_RESERVE } from '../../../src/career/rules'
import { clubKey, type World } from '../../../src/career/world'
import { newWorld, setAllRatings } from '../../support/career'

const shape = (w: World) => Object.entries(w.clubs).map(([k, ids]) => `${k} ${ids.map(id => w.players[id].position).sort().join()}`)

test('마이너 룰5: 구단당 지명·이탈 상한, 보호 선수는 남고, 레벨별 구성과 40인은 그대로', () => {
  const w = newWorld(1)
  protectProspects(w); runRule5(w)
  const before = shape(w), forty = JSON.stringify(w.forty)
  const eligible = new Map(TEAMS.map(t => [t.id, LEVELS.flatMap(l => w.clubs[clubKey(t.id, l)]).filter(id => rule5Eligible(w, id)).length]))
  const picks = runMinorRule5(w)
  expect(picks.length).toBeGreaterThan(0)
  for (const t of TEAMS) {
    expect(picks.filter(p => p.to === t.id).length).toBeLessThanOrEqual(RULE5_MINOR_PICKS)
    expect(picks.filter(p => p.from === t.id).length).toBeLessThanOrEqual(RULE5_MINOR_PICKS)
  }
  for (const p of picks) {
    expect(p.rank).toBeGreaterThan(RULE5_RESERVE)
    expect(p.rank).toBeLessThanOrEqual(eligible.get(p.from)!)
    expect(LEVELS.flatMap(l => w.clubs[clubKey(p.to, l)])).toContain(p.id)
    expect(w.status[p.id].rule5).toBeUndefined()
  }
  expect(shape(w)).toEqual(before)
  expect(JSON.stringify(w.forty)).toBe(forty)
  for (const t of TEAMS) rebalanceOrg(w, t.id)
})

test('마이너 룰5: 내 선수가 지명되면 새 구단 AAA로 옮기고, 정할 선택이 있으면 지명하지 않는다', () => {
  const base = newWorld(1), id = base.me.playerId, from = base.me.teamId
  base.status[id].proSeasons = 5
  base.forty[from] = base.forty[from].filter(x => x !== id)
  // 내 구단의 다른 자격자 38명을 높이고 나머지를 낮춰, 내가 보호선 바로 밖(39위)에 서게 한다
  LEVELS.flatMap(l => base.clubs[clubKey(from, l)]).filter(x => x !== id && rule5Eligible(base, x))
    .forEach((x, i) => setAllRatings(base, x, i < RULE5_RESERVE ? 70 : 20))
  setAllRatings(base, id, 50)
  const run = (choice = false) => {
    const w: World = JSON.parse(JSON.stringify(base))
    if (choice) w.me.choice = { kind: 'minorFA' }
    return { w, pick: runMinorRule5(w).find(p => p.id === id) }
  }
  const { w, pick } = run()
  expect([w.me.teamId, w.me.level]).toEqual([pick!.to, 'AAA'])
  expect(w.clubs[clubKey(pick!.to, 'AAA')]).toContain(id)
  expect(run(true).pick).toBeUndefined()
})
