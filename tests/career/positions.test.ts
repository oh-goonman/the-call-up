import { acceptCandidate, declineCandidate, positionCandidates, requestPosition } from '../../src/career/positions'
import { applyAction, gainPosSkill } from '../../src/career/training'
import { buildSide } from '../../src/career/lineup'
import { eligiblePositions, isUtility } from '../../src/career/generate'
import { effectiveFielding } from '../../src/sim/game'
import type { FieldPosition } from '../../src/sim/types'
import type { World } from '../../src/career/world'
import { clubKey } from '../../src/career/world'
import { newWorld, pitcherInput } from './fixtures'

const ALL: FieldPosition[] = ['C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF']
const setBat = (w: World, id: string, v: number) => { w.players[id].bat = { contact: v, power: v, eye: v, speed: v, fielding: v, arm: v } }
const skillOf = (pos: FieldPosition) => Object.fromEntries(ALL.map(p => [p, p === pos ? 100 : 30])) as Record<FieldPosition, number>

/** 내 클럽의 다른 야수는 모두 약하고(40) 자기 포지션 100·나머지 30 숙련도로 평평하게 만든다. 나는 SS(숙련도 2B 80, 3B 70). */
function flat(): { w: World; me: World['players'][string]; mate: World['players'][string] } {
  const w = newWorld(1)
  const me = w.players[w.me.playerId]
  const others = w.clubs[clubKey(w.me.teamId, w.me.level)].filter(id => id !== me.id && w.players[id].position !== 'P')
  for (const id of others) { setBat(w, id, 40); w.players[id].position = 'DH'; w.players[id].posSkill = skillOf('1B') }
  setBat(w, me.id, 50)
  me.position = 'SS'; me.posSkill = { ...skillOf('SS'), '2B': 80, '3B': 70 }
  return { w, me, mate: w.players[others[0]] }
}

test('(RF5) 투수는 후보가 없고 requestPosition도 거부되며 상태가 그대로다', () => {
  const w = newWorld(1, pitcherInput); w.phase = 'offseason'
  const before = JSON.stringify(w.players)
  expect(positionCandidates(w, w.me.playerId)).toEqual([])
  expect(requestPosition(w, w.me.playerId, 'change', 'LF').ok).toBe(false)
  expect(requestPosition(w, w.me.playerId, 'expand', 'LF').reason).toContain('투수')
  expect(JSON.stringify(w.players)).toBe(before)
})
test('어깨 약한 유격수는 2루 변경 후보(misfit)가 나온다', () => {
  const { w, me } = flat()
  me.bat.arm = 30
  expect(positionCandidates(w, me.id)).toContainEqual({ kind: 'change', position: '2B', reason: 'misfit' })
  me.bat.arm = 40
  expect(positionCandidates(w, me.id).some(c => c.reason === 'misfit')).toBe(false)
})
test('같은 포지션에 8 이상 나은 선수가 있으면 blocked 변경 후보', () => {
  const { w, me, mate } = flat()
  mate.position = 'SS'; mate.posSkill = skillOf('SS'); setBat(w, mate.id, 58)
  const c = positionCandidates(w, me.id)
  expect(c[0]).toEqual({ kind: 'change', position: '2B', reason: 'blocked' })
  expect(c.filter(x => x.reason === 'blocked').map(x => x.position).sort()).toEqual(['2B', '3B'])
  setBat(w, mate.id, 57) // 8 미만 차이면 막힌 게 아니다
  expect(positionCandidates(w, me.id).some(x => x.reason === 'blocked')).toBe(false)
})
test('주전이 아닌 선수는 부족한 포지션 확대 후보(opportunity)', () => {
  const { w, me, mate } = flat()
  mate.position = 'SS'; mate.posSkill = skillOf('SS'); setBat(w, mate.id, 55) // 나보다 낫지만 8 미만이라 막힌 건 아니다
  me.posSkill!.LF = 60
  const c = positionCandidates(w, me.id)
  expect(c).toContainEqual({ kind: 'expand', position: 'LF', reason: 'opportunity' })
  expect(c.length).toBeLessThanOrEqual(3)
  expect(new Set(c.map(x => `${x.kind}:${x.position}`)).size).toBe(c.length)
  // 그 포지션 가능 선수가 이미 2명이면 기회가 아니다
  for (const id of [mate.id, w.clubs[clubKey(w.me.teamId, w.me.level)].find(i => i !== me.id && i !== mate.id && w.players[i].position !== 'P')!]) w.players[id].posSkill!.LF = 70
  expect(positionCandidates(w, me.id).some(x => x.position === 'LF' && x.kind === 'expand')).toBe(false)
})
test('주전이면(가치 1위) 확대 후보가 없다', () => {
  const { w, me } = flat()
  me.posSkill!.LF = 60
  expect(positionCandidates(w, me.id).some(x => x.kind === 'expand')).toBe(false)
})
test('변경 수락: 새 자리가 출전 수준(70)이면 바로, 아니면 지금 자리에서 준비하다 70이 되면 옮긴다. 버린 포지션은 60이 된다', () => {
  const { w, me } = flat()
  me.posSkill!.LF = 55; w.status[me.id].practice = ['LF']; w.me.pendingOffer = { kind: 'change', position: 'LF', reason: 'blocked' }
  acceptCandidate(w, me.id, { kind: 'change', position: 'LF', reason: 'blocked' })
  expect([me.position, me.posSkill!.LF, me.posSkill!.SS, w.me.posSwitch]).toEqual(['SS', 55, 100, 'LF'])
  expect(w.status[me.id].practice).toEqual(['LF']); expect(w.me.pendingOffer).toBeNull()
  expect(positionCandidates(w, me.id)).toEqual([]) // 준비 중에는 새로 권하지 않는다
  gainPosSkill(w, 'LF', 15)
  expect([me.position, me.posSkill!.LF, me.posSkill!.SS, w.me.posSwitch]).toEqual(['LF', 70, 60, undefined])
  expect(w.status[me.id].practice).toEqual([])
  const now = flat()
  now.me.posSkill!.LF = 75
  acceptCandidate(now.w, now.me.id, { kind: 'change', position: 'LF', reason: 'blocked' })
  expect([now.me.position, now.me.posSkill!.SS]).toEqual(['LF', 60])
})
test('확대 수락 + 수비 훈련 → 숙련도 70 이상이면 가능 포지션이 되고 연습 목록에서 빠진다', () => {
  const { w, me } = flat()
  me.posSkill!.LF = 69.5
  acceptCandidate(w, me.id, { kind: 'expand', position: 'LF', reason: 'opportunity' })
  acceptCandidate(w, me.id, { kind: 'expand', position: 'LF', reason: 'opportunity' })
  expect(w.status[me.id].practice).toEqual(['LF'])
  applyAction(w, { kind: 'fielding' })
  expect(eligiblePositions(me)).toContain('LF'); expect(w.status[me.id].practice).toEqual([])
})
test('가능 포지션 3개 이상이고 내야·외야에 걸치면 유틸리티(isUtility)', () => {
  const { me } = flat()
  expect(isUtility(me)).toBe(false)
  me.posSkill!.LF = 70
  expect(eligiblePositions(me).sort()).toEqual(['2B', '3B', 'LF', 'SS'])
  expect(isUtility(me)).toBe(true)
})
test('requestPosition은 시즌 중 거부, 비시즌에 posSkill 40 미만 거부, 가능하면 수락과 같은 효과', () => {
  const { w, me } = flat()
  me.posSkill!.LF = 55; me.posSkill!.RF = 39
  expect(requestPosition(w, me.id, 'expand', 'LF').ok).toBe(false)
  w.phase = 'offseason'
  expect(requestPosition(w, me.id, 'expand', 'RF').ok).toBe(false)
  expect(requestPosition(w, me.id, 'change', 'SS').ok).toBe(false)   // 같은 포지션
  expect(requestPosition(w, me.id, 'expand', '2B').ok).toBe(false)   // 이미 가능
  expect(requestPosition(w, me.id, 'expand', 'LF')).toEqual({ ok: true })
  expect(w.status[me.id].practice).toEqual(['LF'])
  delete w.me.posAsked // 다음 비시즌
  expect(requestPosition(w, me.id, 'change', 'LF').ok).toBe(true)
  expect([me.position, w.me.posSwitch]).toEqual(['SS', 'LF']) // LF 55: 준비하다 옮긴다
})
test('declineCandidate는 거절 수를 올리고 제안을 지운다', () => {
  const { w } = flat()
  w.me.pendingOffer = { kind: 'change', position: 'LF', reason: 'misfit' }
  declineCandidate(w)
  expect(w.me.pendingOffer).toBeNull()
})
test('연습 포지션 선수는 day % 7 === 0인 날 라인업에서 연습 포지션에 설 수 있다', () => {
  const w = newWorld(1) // 실제 야수들이 있는 월드: 다른 자리는 정상 선수가 채운다
  const me = w.players[w.me.playerId]
  me.position = '1B'; me.posSkill = { ...skillOf('1B'), '1B': 30 } // 어디도 소화 못 함
  me.posSkill.LF = 60; setBat(w, me.id, 99); w.status[me.id].practice = ['LF']
  const at = (day: number) => buildSide(w, w.me.teamId, w.me.level, day).lineup.find(s => s.player.id === me.id)?.position
  expect(at(7)).toBe('LF')
  expect(at(3)).not.toBe('LF')
})
test('숙련도가 낮은 포지션에 서면 수비가 낮아진다(effectiveFielding)', () => {
  const { me } = flat()
  me.bat.fielding = 60
  expect(effectiveFielding(me, 'SS')).toBe(60)
  expect(effectiveFielding(me, 'LF')).toBeLessThan(effectiveFielding(me, 'SS'))
})

const offer = (reason: 'blocked' | 'misfit') => ({ kind: 'change' as const, position: '2B' as const, reason })
const starts = (w: World, day: number) => buildSide(w, w.me.teamId, w.me.level, day).lineup.some(s => s.player.id === w.me.playerId)

test('자리가 막힌 권유를 거절하면 사흘에 하루 선발에서 빠진다', () => {
  const w = newWorld(1); setBat(w, w.me.playerId, 99)
  w.me.pendingOffer = offer('blocked'); declineCandidate(w)
  expect([starts(w, 3), starts(w, 4), starts(w, 5), starts(w, 6)]).toEqual([false, true, true, false])
  w.me.bench!.year++; expect(starts(w, 3)).toBe(true)
  w.me.bench = { year: w.year, club: 'other:MLB' }; expect(starts(w, 3)).toBe(true)
})
test('몸에 안 맞는다는 권유를 거절하면 출장은 그대로다', () => {
  const w = newWorld(1); w.me.pendingOffer = offer('misfit'); declineCandidate(w)
  expect(w.me.bench).toBeUndefined()
})
test('비시즌에 거절하면 다음 시즌에 적용된다', () => {
  const w = newWorld(1); w.phase = 'offseason'; w.me.pendingOffer = offer('blocked'); declineCandidate(w)
  expect(w.me.bench!.year).toBe(w.year + 1)
})
test('야수가 9명뿐이면 빠지는 날에도 선발로 나간다', () => {
  const w = newWorld(1), key = clubKey(w.me.teamId, w.me.level)
  const hit = w.clubs[key].filter(id => w.players[id].position !== 'P')
  const keep = new Set([w.me.playerId, ...hit.filter(id => id !== w.me.playerId).slice(0, 8)])
  w.clubs[key] = w.clubs[key].filter(id => w.players[id].position === 'P' || keep.has(id))
  w.me.pendingOffer = offer('blocked'); declineCandidate(w)
  expect(starts(w, 3)).toBe(true)
})
