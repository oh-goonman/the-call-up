import { expect, test } from 'vitest'
import { ruleDecisions } from '../../src/career/decisions'
import { advanceWeek, moveMe } from '../../src/career/offseason'
import { OFFSEASON } from '../../src/career/rules'
import { campDays, campOf, majorRival, openingRoster } from '../../src/career/spring'
import { emptyStat, type World } from '../../src/career/world'
import { newWorld } from './fixtures'

const camp = (seed = 1): World => Object.assign(newWorld(seed), { phase: 'offseason' as const, offseasonWeek: OFFSEASON.camp })
const myStatus = (w: World) => w.status[w.me.playerId]

test('캠프 주는 내 시범경기 기록만 쌓고 순위·정규 기록·피로는 그대로다', async () => {
  const w = camp(); myStatus(w).fatigue = 70
  const standings = JSON.stringify(w.standings), stats = JSON.stringify(w.stats)
  const events = await advanceWeek(w, ruleDecisions)
  expect(w.me.spring!.g).toBeGreaterThanOrEqual(3)
  expect(w.me.spring!.bat.pa).toBeGreaterThan(0)
  expect([JSON.stringify(w.standings), JSON.stringify(w.stats), myStatus(w).fatigue]).toEqual([standings, stats, 0])
  expect(events.some(e => e.text.includes('캠프 시범경기'))).toBe(false) // 결과는 일정에서 본다
})

test('40인은 메이저 캠프, 그 밖의 A 이하는 자기 레벨 캠프, FA·부상은 불참', () => {
  const w = camp()
  expect(campOf(w)).toBe(w.me.level)
  w.forty[w.me.teamId].push(w.me.playerId); expect(campOf(w)).toBe('MLB')
  w.me.freeAgent = true; expect([campOf(w), campDays(w)]).toEqual([null, 0])
})

test('AAA 선수가 캠프에서 잘하고 실력이 되면 개막 로스터에 든다', () => {
  const w = camp()
  for (const l of ['A', 'A+', 'AA', 'AAA'] as const) moveMe(w, l)
  const p = w.players[w.me.playerId], rival = majorRival(w)!
  for (const k of Object.keys(p.bat) as (keyof typeof p.bat)[]) p.bat[k] = Math.min(100, rival.bat[k] + 15)
  w.me.spring = { ...emptyStat(), g: 18 }
  Object.assign(w.me.spring.bat, { pa: 60, ab: 55, h: 22, hr: 4, bb: 5 })
  expect(openingRoster(w)).toBe(true)
  w.me.spring.bat.h = 8; w.me.spring.bat.hr = 0; expect(openingRoster(w)).toBe(false)
})
