import { canChangePitcher } from '../../src/sim/game'

test('3타자 규칙: 3명을 상대했거나 이닝이 막 시작될 때, 부상일 때만 투수를 바꾼다', () => {
  expect(canChangePitcher({ atStart: false, batters: 0 })).toBe(false)
  expect(canChangePitcher({ atStart: false, batters: 2 })).toBe(false)
  expect(canChangePitcher({ atStart: false, batters: 3 })).toBe(true)
  expect(canChangePitcher({ atStart: true, batters: 1 })).toBe(true) // 앞 이닝을 끝낸 뒤
  expect(canChangePitcher({ atStart: false, batters: 1, mustPull: true })).toBe(true) // 부상
})
