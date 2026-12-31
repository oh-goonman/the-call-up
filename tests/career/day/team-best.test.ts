import { expect, it } from 'vitest'
import { teamBest } from '../../../src/career/day'

const side = { lineup: [{ player: { id: 'me' } }, { player: { id: 'mate' } }], bench: [], startingPitcher: { id: 'sp' }, bullpen: [{ id: 'cl' }] } as never
const bat = (h: number, hr = 0) => ({ pa: 4, ab: 4, h, d: 0, t: 0, hr, bb: 0, hbp: 0, sf: 0 })
const game = (batting: object, pitching: object = {}) => ({ batting, pitching }) as never
const pitch = (outs: number, r: number, sv = 0) => ({ outs, r, sv })

it('이긴 경기에서 팀 내 점수가 가장 높을 때만 수훈 선수다', () => {
  expect(teamBest(side, game({ me: bat(3, 1), mate: bat(1) }), 'me', true)).toBe(true)
  expect(teamBest(side, game({ me: bat(1), mate: bat(3, 1) }), 'me', true)).toBe(false)
  expect(teamBest(side, game({ me: bat(3, 1) }), 'me', false)).toBe(false) // 진 경기
  expect(teamBest(side, game({ me: bat(0), mate: bat(0) }), 'me', true)).toBe(false) // 모두 부진
})

it('타자의 맹타는 세이브보다, 선발의 호투는 평범한 안타보다 앞선다', () => {
  expect(teamBest(side, game({ me: bat(3, 1) }, { cl: pitch(3, 0, 1) }), 'me', true)).toBe(true)
  expect(teamBest(side, game({ mate: bat(2) }, { sp: pitch(18, 1) }), 'sp', true)).toBe(true)
})
