import { expect, test } from 'vitest'
import { buildSide } from '../../src/career/lineup'
import { clubKey, type World } from '../../src/career/world'
import { npcOf } from '../../src/npc/state'
import type { FieldPosition } from '../../src/sim/types'
import { newWorld, playedLog } from './fixtures'

const setBat = (w: World, id: string, v: number) => { const b = w.players[id].bat; for (const k of Object.keys(b)) (b as unknown as Record<string, number>)[k] = v }
const hitLine = (h: number) => ({ pa: 6, ab: 6, h, d: 0, t: 0, hr: 0, r: 0, rbi: 0, bb: 0, hbp: 0, k: 0, sb: 0, cs: 0, sh: 0, sf: 0, ph: 0 })

/** 내 선수만 49, 나머지 야수는 50 */
function close() {
  const w = newWorld(1, { age: 23 })
  for (const id of w.clubs[clubKey(w.me.teamId, w.me.level)]) if (w.players[id].position !== 'P') setBat(w, id, 50)
  setBat(w, w.me.playerId, 49)
  recent(w) // 근소한 차이의 선발 보장이 끼어들지 않게
  return w
}
const recent = (w: World, n = 1, patch = {}) => playedLog(w, n, { pos: w.players[w.me.playerId].position as FieldPosition, ...patch })
const mySpot = (w: World) => buildSide(w, w.me.teamId, w.me.level, 1).lineup.find(s => s.player.id === w.me.playerId)?.position ?? null
const starts = (w: World) => buildSide(w, w.me.teamId, w.me.level, 1).lineup.some(s => s.player.id === w.me.playerId)

test('조금 모자라면 벤치, 최근에 잘 치면 선발', () => {
  const w = close()
  expect(starts(w)).toBe(false)
  recent(w, 10, { bat: hitLine(3) })
  expect(starts(w)).toBe(true)
})
test('감독이 믿으면 선발', () => {
  const w = close()
  npcOf(w, 'manager').trust = 100
  expect(starts(w)).toBe(true)
})
test('타석이 적으면 성적 보정도 작다', () => {
  const w = close()
  setBat(w, w.me.playerId, 46)
  recent(w, 1, { bat: hitLine(4) }) // 6타석이면 보정의 10분의 1
  expect(starts(w)).toBe(false)
})

test('주 포지션 숙련도 80은 선발을 고를 때 감점하지 않는다', () => {
  const w = close()
  setBat(w, w.me.playerId, 51)
  expect(mySpot(w)).toBe(w.players[w.me.playerId].position)
})
test('주전과 오버롤 차이가 3 이내면 세 경기에 한 번은 주 포지션 선발', () => {
  const w = close()
  setBat(w, w.me.playerId, 47)
  const pos = w.players[w.me.playerId].position as FieldPosition
  playedLog(w, 3, { started: false, played: false })
  expect(mySpot(w)).toBe(pos)
  Object.assign(w.me.log![1], { started: true, played: true, pos })
  expect(mySpot(w)).toBeNull()
  setBat(w, w.me.playerId, 46) // 4 차이는 보장하지 않는다
  playedLog(w, 3, { started: false, played: false })
  expect(mySpot(w)).toBeNull()
})
