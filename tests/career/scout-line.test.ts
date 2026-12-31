import { expect, test } from 'vitest'
import { scoutLine } from '../../src/career/debut'
import { newWorld, pitcherInput } from '../support/career'

test('스카우트의 첫인상은 플레이스타일과 가장 강한 능력을 말한다', () => {
  const w = newWorld(1), p = w.players[w.me.playerId]
  p.batStyles.s1 = 'power'
  Object.assign(p.bat, { contact: 70, power: 50, eye: 40, speed: 40, fielding: 40, arm: 40 })
  expect(scoutLine(p)).toBe('담장을 넘기는 그 스윙에 눈이 갔습니다. 컨택도 좋더군요.')
  p.bat.power = 75
  expect(scoutLine(p)).toBe('담장을 넘기는 그 스윙에 눈이 갔습니다. 그 파워, 진짜더군요.')
})

test('투수도 플레이스타일에 따라 다르다', () => {
  const w = newWorld(1, pitcherInput), p = w.players[w.me.playerId]
  p.pitchStyles!.s1 = 'doctorK'
  expect(scoutLine(p)).toMatch(/^방망이를 헛돌리는 공이/)
})
