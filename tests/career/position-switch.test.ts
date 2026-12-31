import { expect, test } from 'vitest'
import { mySkillFor } from '../../src/career/generate'
import { acceptCandidate, positionCandidates } from '../../src/career/positions'
import { gainPosSkill } from '../../src/career/training'
import type { World } from '../../src/career/world'

test('전환 준비 중에 다른 자리로 바로 옮기면 준비하던 전환은 취소된다', () => {
  const w = {
    me: { playerId: 'me', teamId: 'NYY', level: 'MLB', posSwitch: 'SS' }, news: [], npcs: {}, year: 1, dayIndex: 0,
    players: { me: { id: 'me', position: '2B', posSkill: { ...mySkillFor('2B', []), SS: 60, CF: 80 } } },
    status: { me: { practice: ['SS'] } },
  } as never as World
  acceptCandidate(w, 'me', { kind: 'change', position: 'CF', reason: 'opportunity' })
  expect([w.players.me.position, w.me.posSwitch, w.status.me.practice]).toEqual(['CF', undefined, []])
  gainPosSkill(w, 'SS', 30)
  expect(w.players.me.position).toBe('CF')
})

test('지금 자리가 맞지 않으면 육성 목표 밖의 자리도 권한다', () => {
  const w = {
    me: { playerId: 'me', teamId: 'NYY', level: 'MLB', goal: 'C' }, clubs: { 'NYY:MLB': ['me'] },
    players: { me: { id: 'me', position: 'C', posSkill: mySkillFor('C', []), bat: { contact: 50, power: 50, eye: 50, speed: 50, fielding: 30, arm: 50 } } },
    status: { me: { practice: [], il: null } },
  } as never as World
  expect(positionCandidates(w, 'me').map(c => [c.position, c.reason])).toContainEqual(['1B', 'misfit'])
})
