import { expect, test } from 'vitest'
import { milestones } from '../../src/career/milestones'
import type { DayReport } from '../../src/career/day'
import { emptyStat, type SeasonLine, type World } from '../../src/career/world'
import { newWorld } from './fixtures'

const line = (w: World, patch: { g?: number; h?: number; hr?: number }, level: SeasonLine['level'] = 'AA', year = w.year): SeasonLine => {
  const stat = { ...emptyStat(), g: patch.g ?? 1 }
  Object.assign(stat.bat, { h: patch.h ?? 0, hr: patch.hr ?? 0 })
  return { year, teamId: w.me.teamId, level, stat }
}
const today = (bat: { h?: number; hr?: number; d?: number; t?: number }, level = 'AA') =>
  ({ myGame: { level, played: true, bat: { h: 0, hr: 0, d: 0, t: 0, rbi: 0, sb: 0, ...bat }, pitch: null } }) as unknown as DayReport

test('첫 경기의 첫 안타는 데뷔와 첫 안타', () => {
  const w = newWorld(1); w.me.splits = [line(w, { h: 1 })]
  expect(milestones(w, today({ h: 1 })).join('|')).toMatch(/프로 데뷔.*\|.*프로 첫 안타/)
})

test('평범한 활약은 마일스톤이 아니다', () => {
  const w = newWorld(1); w.me.splits = [line(w, { g: 20, h: 30, hr: 3 })]
  expect(milestones(w, today({ h: 3 }))).toEqual([])
})

test('데뷔 첫 시즌 두 자릿수 홈런은 10호를 친 날 한 번', () => {
  const w = newWorld(1); w.me.splits = [line(w, { g: 50, h: 50, hr: 10 })]
  expect(milestones(w, today({ h: 1, hr: 1 }))).toEqual([expect.stringContaining('데뷔 첫 시즌 두 자릿수 홈런')])
  w.me.splits = [line(w, { g: 50, h: 50, hr: 11 })]
  expect(milestones(w, today({ h: 1, hr: 1 }))).toEqual([])
})

test('메이저 첫 안타는 마이너 기록이 있어도 나온다', () => {
  const w = newWorld(1); w.me.splits = [line(w, { g: 90, h: 100 }, 'AAA'), line(w, { g: 3, h: 1 }, 'MLB')]
  expect(milestones(w, today({ h: 1 }, 'MLB'))).toEqual([expect.stringContaining('메이저 첫 안타')])
})

test('출전하지 않은 날은 없다', () => {
  const w = newWorld(1)
  expect(milestones(w, { myGame: null } as unknown as DayReport)).toEqual([])
})
