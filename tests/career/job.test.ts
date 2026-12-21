import { shownJob } from '../../src/career/job'
import { rotationOf } from '../../src/career/lineup'
import { ELIGIBLE_SKILL } from '../../src/sim/types'
import { queueChat } from '../../src/career/chat'
import { clubKey } from '../../src/career/world'
import { newWorld } from './fixtures'

test('타자의 보직: 맡을 수 있는 자리를 모두 담는 가장 좁은 목표 이름', () => {
  const w = newWorld(1), p = w.players[w.me.playerId]
  p.position = 'SS'; p.posSkill = { ...(p.posSkill as object), '2B': 0, '3B': 0, '1B': 0 } as never
  expect(shownJob(w)).toBe('전문 유격수')
  p.posSkill = { ...(p.posSkill as object), '2B': ELIGIBLE_SKILL } as never
  expect(shownJob(w)).toBe('센터라인 내야수')
  p.posSkill = { ...(p.posSkill as object), '3B': ELIGIBLE_SKILL } as never
  expect(shownJob(w)).toBe('내야 유틸리티')
  p.position = '3B'; p.posSkill = { ...(p.posSkill as object), '2B': 0, SS: 0, '1B': ELIGIBLE_SKILL } as never
  expect(shownJob(w)).toBe('코너 내야수')
})

test('투수의 보직: 로테이션이면 선발 투수, 아니면 불펜 보직', () => {
  const w = newWorld(8, { position: 'P', pitchStyles: { s1: 'power', s2: 'aggressive', s3: 'strikeout' } }); w.phase = 'season'
  const inRot = rotationOf(w, w.clubs[clubKey(w.me.teamId, w.me.level)]).some(p => p.id === w.me.playerId)
  expect(shownJob(w)).toBe(inRot ? '선발 투수' : '불펜 투수')
})

test('감독이 알리기 전에는 보직이 보이지 않는다', () => {
  const hit = newWorld(1)
  expect(shownJob(hit)).toBeTruthy()
  queueChat(hit, 'meet.team', '면담')
  expect(shownJob(hit)).toBeUndefined() // 면담을 확인하기 전
  const w = newWorld(1, { position: 'P', pitchStyles: { s1: 'power', s2: 'aggressive', s3: 'strikeout' } }), key = clubKey(w.me.teamId, w.me.level)
  w.phase = 'season'; w.pen = { [key]: { year: w.year, day: 0, roles: { [w.me.playerId]: 'closer' }, prev: {} } }
  expect(shownJob(w)).toBeUndefined() // 배정은 받았지만 아직 알리지 않음
  w.me.penTold = { club: key, role: 'closer' }
  expect(shownJob(w)).toBe('클로저')
  w.pen[key].roles[w.me.playerId] = 'setup'
  expect(shownJob(w)).toBe('클로저') // 새 보직은 알리기 전까지 이전에 알린 보직
  queueChat(w, 'usage.pen', '바뀜', { oldRole: 'closer', newRole: 'setup', move: 'down' })
  w.me.penTold = { club: key, role: 'setup' }
  expect(shownJob(w)).toBe('클로저') // 통보를 확인하기 전
  w.me.chats = []
  expect(shownJob(w)).toBe('셋업맨')
})
