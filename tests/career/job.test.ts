import { shownJob } from '../../src/career/job'
import { rotationOf } from '../../src/career/lineup'
import { ELIGIBLE_SKILL } from '../../src/sim/types'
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
