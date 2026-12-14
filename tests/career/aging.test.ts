import { expect, test } from 'vitest'
import { newWorld } from './fixtures'
import { releaseAged } from '../../src/career/growth'
import { intake } from '../../src/career/draft'
import { advanceWeek } from '../../src/career/offseason'
import { ruleDecisions } from '../../src/career/decisions'
import { clubKey, type World } from '../../src/career/world'
import { createRng } from '../../src/sim/rng'
import { MINOR_AGE_CAP } from '../../src/career/rules'

const unprotected = (w: World, teamId: string, level: 'ROK' | 'A') =>
  w.clubs[clubKey(teamId, level)].filter(id => id !== w.me.playerId && !w.forty[teamId].includes(id))

test('나이 상한을 넘긴 마이너 선수는 방출되고 같은 포지션의 신인이 루키팀에 들어온다', () => {
  const w = newWorld(1), team = w.me.teamId
  const [over, atCap] = unprotected(w, team, 'A')
  w.players[over].age = MINOR_AGE_CAP.A + 1
  w.players[atCap].age = MINOR_AGE_CAP.A
  const position = w.players[over].position
  const size = () => Object.values(w.clubs).reduce((n, ids) => n + ids.length, 0)
  const before = size(), rok = new Set(w.clubs[clubKey(team, 'ROK')])
  releaseAged(w)
  expect(w.players[over]).toBeUndefined()
  expect(w.status[over]).toBeUndefined()
  expect(w.players[atCap]).toBeDefined()
  expect(size()).toBe(before)
  const added = w.clubs[clubKey(team, 'ROK')].filter(id => !rok.has(id)).map(id => w.players[id])
  expect(added.map(p => p.position)).toContain(position)
  expect(added.every(p => p.age <= MINOR_AGE_CAP.ROK)).toBe(true)
})

test('내 선수와 40인 선수는 나이 상한을 넘겨도 남는다', () => {
  const w = newWorld(1)
  const forty = w.forty[w.me.teamId].find(id => w.clubs[clubKey(w.me.teamId, 'AAA')].includes(id))!
  w.players[forty].age = 36
  w.players[w.me.playerId].age = 36
  releaseAged(w)
  expect(w.players[forty]).toBeDefined()
  expect(w.players[w.me.playerId]).toBeDefined()
})

test('비시즌 조직 재편 주에 나이 상한이 적용된다', async () => {
  const w = newWorld(1)
  const id = unprotected(w, w.me.teamId, 'ROK')[0]
  w.players[id].age = 30
  w.phase = 'offseason'; w.offseasonWeek = 2
  await advanceWeek(w, ruleDecisions)
  expect(w.players[id]).toBeUndefined()
})

test('신인 자리는 능력치가 비슷하면 나이 많은 선수부터 비운다', () => {
  const w = newWorld(1), team = w.me.teamId
  const [young, old] = unprotected(w, team, 'ROK')
  for (const id of unprotected(w, team, 'ROK')) {
    const p = w.players[id], v = id === young ? 28 : id === old ? 32 : 70
    for (const r of [p.bat, p.pitch]) if (r) for (const k of Object.keys(r)) (r as unknown as Record<string, number>)[k] = v
    p.age = id === old ? 22 : 17
  }
  intake(w, createRng(1), team, [{ nationality: 'USA', age: 18, mean: 30 }], new Set())
  expect(w.players[old]).toBeUndefined()
  expect(w.players[young]).toBeDefined()
})
