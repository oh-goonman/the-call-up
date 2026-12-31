import { expect, test } from 'vitest'
import { fillMinorStaffs, MINOR_HEALTHY_PITCHERS, rosterProblems } from '../../../src/career/roster'
import { newWorld } from '../../support/career'

test('다친 투수가 많은 마이너 클럽은 아래 레벨과 자유계약 풀에서 채운다', () => {
  const w = newWorld(1)
  const healthy = (key: 'NYM:AAA' | 'NYM:ROK') => w.clubs[key].filter(id => w.players[id].position === 'P' && !w.status[id].injury).length
  const pitchers = w.clubs['NYM:AAA'].filter(id => w.players[id].position === 'P' && id !== w.me.playerId)
  for (const id of pitchers.slice(0, 7)) w.status[id].injury = { name: '어깨', daysLeft: 30 } as never
  expect(healthy('NYM:AAA')).toBeLessThan(MINOR_HEALTHY_PITCHERS)
  fillMinorStaffs(w)
  expect(healthy('NYM:AAA')).toBeGreaterThanOrEqual(MINOR_HEALTHY_PITCHERS)
  expect(healthy('NYM:ROK')).toBeGreaterThanOrEqual(8)
  expect(rosterProblems(w)).toEqual([])
})

test('아래 레벨보다 나은 자유계약 투수가 있으면 영입해 채운다', () => {
  const w = newWorld(1)
  const pitchers = w.clubs['NYM:AAA'].filter(id => w.players[id].position === 'P' && id !== w.me.playerId)
  for (const id of pitchers.slice(0, 4)) w.status[id].injury = { name: '어깨', daysLeft: 30 } as never
  const ace = w.clubs['BOS:AAA'].find(id => w.players[id].position === 'P' && id !== w.me.playerId)!
  w.clubs['BOS:AAA'].splice(w.clubs['BOS:AAA'].indexOf(ace), 1); w.freeAgents.push(ace)
  Object.assign(w.players[ace], { age: 22 })
  for (const k of Object.keys(w.players[ace].pitch!)) (w.players[ace].pitch as unknown as Record<string, number>)[k] = 95
  fillMinorStaffs(w)
  expect(w.clubs['NYM:AAA']).toContain(ace)
  expect(w.freeAgents).not.toContain(ace)
  expect(rosterProblems(w)).toEqual([])
})
