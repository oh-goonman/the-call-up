import { expect, test } from 'vitest'
import { playDay } from '../../src/career/day'
import { TRAVEL_FATIGUE } from '../../src/career/rules'
import { travelHours, type ScheduleDay } from '../../src/career/schedule'
import { clubKey, type World } from '../../src/career/world'
import { newWorld } from './fixtures'

const day = (home: string, away: string): ScheduleDay => ({ kind: 'game', month: 4, dom: 1, games: [{ level: 'MLB', home, away }] })
const off: ScheduleDay = { kind: 'off', month: 4, dom: 2, games: [] }

test('두 경기장의 시차', () => {
  expect(travelHours('NYY', 'LAD')).toBe(3)
  expect(travelHours('LAD', 'SF')).toBe(0)
})

/** 직전 경기장만 다른 월드에서 같은 1일 경기를 한다. 돔(TB)이라 비가 없다 */
function play(before: string, setup = (w: World) => { w.schedule[1] = day('TB', 'NYY') }) {
  const w = newWorld(1)
  setup(w); w.dayIndex = 1
  w.parks = { NYY: before, TB: 'TB' }
  for (const s of Object.values(w.status)) s.fatigue = 0
  expect(playDay(w).games).toBe(1)
  return w
}
const gain = (moved: World, stayed: World, t: string) => new Set(moved.clubs[clubKey(t, 'MLB')].filter(id => stayed.status[id].fatigue > 0)
  .map(id => moved.status[id].fatigue - stayed.status[id].fatigue))

test('시차 2시간 이상을 옮긴 팀만 피로가 더 쌓인다', () => {
  const moved = play('SEA'), stayed = play('TB')
  expect(gain(moved, stayed, 'NYY')).toEqual(new Set([TRAVEL_FATIGUE]))
  expect(gain(moved, stayed, 'TB')).toEqual(new Set([0]))
  expect(moved.parks!.NYY).toBe('TB')
})

test('순연 경기장도 거친 곳으로 센다', () => {
  const makeup = (w: World) => { w.schedule[1] = off; w.makeups[1] = [{ level: 'MLB', home: 'TB', away: 'NYY' }] }
  const moved = play('SEA', makeup), stayed = play('TB', makeup)
  expect(gain(moved, stayed, 'NYY')).toEqual(new Set([TRAVEL_FATIGUE]))
  expect(moved.parks!.NYY).toBe('TB')
})

test('새 시즌 첫날은 지난 시즌 경기장에서 온 것으로 치지 않는다', () => {
  const w = newWorld(1)
  w.parks = { NYY: 'SEA' }
  w.schedule[0] = day('TB', 'NYY')
  const clean = structuredClone(w)
  delete clean.parks
  playDay(w); playDay(clean)
  expect(w.status).toEqual(clean.status)
})
