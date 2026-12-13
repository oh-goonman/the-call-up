import { expect, test } from 'vitest'
import { playDay } from '../../src/career/day'
import { TRAVEL_FATIGUE } from '../../src/career/rules'
import { travelHours, type ScheduleDay } from '../../src/career/schedule'
import { clubKey } from '../../src/career/world'
import { newWorld } from './fixtures'

const day = (home: string, away: string): ScheduleDay => ({ kind: 'game', month: 4, dom: 1, games: [{ level: 'MLB', home, away }] })
const off: ScheduleDay = { kind: 'off', month: 4, dom: 2, games: [] }

test('직전 경기장과의 시차', () => {
  const s = [day('NYY', 'BOS'), off, day('LAD', 'NYY')]
  expect(travelHours(s, 2, 'NYY')).toBe(3)
  expect(travelHours(s, 2, 'LAD')).toBe(0)
  expect(travelHours(s, 0, 'NYY')).toBe(0)
})

/** 전날 경기장만 다른 월드에서 같은 1일 경기를 한다. 돔(TB)이라 비가 없다 */
function play(before: string) {
  const w = newWorld(1)
  w.schedule[0] = day(before, 'NYY'); w.schedule[1] = day('TB', 'NYY'); w.dayIndex = 1
  for (const s of Object.values(w.status)) s.fatigue = 0
  expect(playDay(w).games).toBe(1)
  return w
}

test('시차 2시간 이상을 옮긴 팀만 피로가 더 쌓인다', () => {
  const moved = play('SEA'), stayed = play('TB')
  const gain = (t: string) => moved.clubs[clubKey(t, 'MLB')].filter(id => stayed.status[id].fatigue > 0)
    .map(id => moved.status[id].fatigue - stayed.status[id].fatigue)
  expect(gain('NYY').length).toBeGreaterThan(8)
  expect(new Set(gain('NYY'))).toEqual(new Set([TRAVEL_FATIGUE]))
  expect(new Set(gain('TB'))).toEqual(new Set([0]))
})
