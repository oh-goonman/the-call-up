import { clubKey } from '../../src/career/world'
import { scheduleRows } from '../../src/ui/schedule'
import { newWorld } from '../career/fixtures'

test('쉬겠다고 한 날만 휴식이고, 권유를 거절해 뺀 날은 벤치로 보인다', () => {
  const w = newWorld(1); w.me.level = 'MLB'; w.dayIndex = 3
  const club = clubKey(w.me.teamId, 'MLB'), base = { y: w.year, club, played: false, started: false, slot: null, role: null, bat: null, pitch: null } as const
  w.me.log = [{ ...base, d: 0, sat: true }, { ...base, d: 1, sat: true, declined: true }, { ...base, d: 2 }]
  const [a, b, c] = scheduleRows(w, 3)
  expect([a.appearance, b.appearance, c.appearance]).toEqual(['휴식', '벤치', '벤치'])
})
