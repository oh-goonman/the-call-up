import { expect, test } from 'vitest'
import { buildSide } from '../../src/career/lineup'
import { acceptCandidate, requestPosition, switchPosition } from '../../src/career/positions'
import { gainPosSkill } from '../../src/career/training'
import { trainablePositions } from '../../src/career/training'
import { clubKey, type World, myPlayer } from '../../src/career/world'
import type { FieldPosition } from '../../src/sim/types'
import { newWorld, playedLog } from './fixtures'

const shortstop = () => newWorld(1, { position: 'SS', age: 23 })
const move = (w: World, kind: 'change' | 'expand', position: FieldPosition) => acceptCandidate(w, w.me.playerId, { kind, position, reason: 'opportunity' })
const can = (w: World) => trainablePositions(myPlayer(w), w.status[w.me.playerId].practice)

test('변경하면 버린 포지션은 60이 되어 훈련에서 빠지고, 돌아갈 때는 60에서 시작한다', () => {
  const w = shortstop()
  move(w, 'change', '2B')
  expect([myPlayer(w).position, myPlayer(w).posSkill!.SS, myPlayer(w).posSkill!['2B']]).toEqual(['2B', 60, 80]) // 가까운 자리는 높게 시작
  expect(can(w)).toEqual(['2B'])
  myPlayer(w).posSkill!['2B'] = 100
  move(w, 'change', 'SS') // 60이라 아직 경기에서 맡을 수준이 아니다: 2루수로 뛰며 유격수를 준비한다
  expect([myPlayer(w).position, myPlayer(w).posSkill!.SS, myPlayer(w).posSkill!['2B'], w.me.posSwitch]).toEqual(['2B', 60, 100, 'SS'])
  gainPosSkill(w, 'SS', 10) // 70이 되면 옮긴다
  expect([myPlayer(w).position, myPlayer(w).posSkill!.SS, myPlayer(w).posSkill!['2B'], w.me.posSwitch]).toEqual(['SS', 70, 60, undefined])
  expect(can(w)).toEqual(['SS'])
})

test('먼 자리로 바꾸면 40, 확대는 가까워도 60부터', () => {
  const far = shortstop(); move(far, 'change', 'CF')
  expect(myPlayer(far).posSkill!.CF).toBe(40)
  const w = shortstop(); move(w, 'expand', '2B')
  expect([myPlayer(w).position, myPlayer(w).posSkill!.SS, myPlayer(w).posSkill!['2B']]).toEqual(['SS', 80, 60])
  expect(can(w)).toEqual(['2B', 'SS'])
})

test('확대로 익힌 자리는 변경해도 남고, 그 자리로 변경 요청도 할 수 있다', () => {
  const w = shortstop(); w.phase = 'offseason'
  move(w, 'expand', '3B'); myPlayer(w).posSkill!['3B'] = 75; w.status[w.me.playerId].practice = []
  for (const q of Object.values(w.players)) if (q.id !== w.me.playerId && q.position === '3B') for (const k of Object.keys(q.bat)) q.bat[k as keyof typeof q.bat] = 20 // 팀 사정으로 거절되지 않게
  expect(requestPosition(w, w.me.playerId, 'change', '3B')).toEqual({ ok: true })
  expect([myPlayer(w).position, myPlayer(w).posSkill!['3B'], myPlayer(w).posSkill!.SS]).toEqual(['3B', 75, 60])
})

/** 나보다 훨씬 나은 선수들 사이 */
function weak(w: World) {
  for (const id of w.clubs[clubKey(w.me.teamId, w.me.level)]) if (w.players[id].position !== 'P' && id !== w.me.playerId) {
    for (const k of Object.keys(w.players[id].bat)) (w.players[id].bat as unknown as Record<string, number>)[k] = 70
    // 주전이 쉬는 날 내 선수가 대신 나가지 않게, 다른 내야수도 2루를 볼 수 있게 한다
    if (['SS', '3B', '1B'].includes(w.players[id].position)) w.players[id].posSkill = { ...w.players[id].posSkill, '2B': Math.max(w.players[id].posSkill?.['2B'] ?? 0, 70) } as NonNullable<typeof w.players[string]['posSkill']>
  }
}
const spot = (w: World) => buildSide(w, w.me.teamId, w.me.level, 1).lineup.find(s => s.player.id === w.me.playerId)?.position ?? null
const gamesAgo = (w: World, pos: FieldPosition, others: number) => {
  playedLog(w, others + 1, { started: false, played: false })
  Object.assign(w.me.log![0], { started: true, played: true, pos })
}

test('변경한 자리가 덜 익었으면 주 포지션은 그대로 두고 두 경기에 한 번은 그 자리로 선발', () => {
  const w = shortstop(); weak(w); move(w, 'change', 'CF')
  expect([myPlayer(w).position, w.me.posSwitch]).toEqual(['SS', 'CF'])
  expect(spot(w)).toBe('CF')
  gamesAgo(w, 'CF', 0); expect(spot(w)).toBeNull()
  gamesAgo(w, 'CF', 1); expect(spot(w)).toBe('CF')
  w.status[w.me.playerId].fatigue = 90; expect(spot(w)).toBeNull() // 지치면 보장하지 않는다
})

test('확대 연습 자리는 다섯 경기에 한 번 선발', () => {
  const w = shortstop(); weak(w); move(w, 'expand', '2B')
  gamesAgo(w, '2B', 3); expect(spot(w)).toBeNull()
  gamesAgo(w, '2B', 4); expect(spot(w)).toBe('2B')
})

test('70을 넘어도 80까지는 선발 보장이 이어진다', () => {
  const w = shortstop(); weak(w); move(w, 'change', 'CF')
  myPlayer(w).posSkill!.CF = 75; switchPosition(w)
  expect([myPlayer(w).position, spot(w)]).toEqual(['CF', 'CF'])
})
