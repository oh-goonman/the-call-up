import { expect, test } from 'vitest'
import { afterGame } from '../../src/career/day'
import { buildSide } from '../../src/career/lineup'
import { penStreak } from '../../src/career/status'
import { createRng } from '../../src/sim/rng'
import type { GameResult } from '../../src/sim/game'
import { clubKey, emptyPitch, statOf } from '../../src/career/world'
import { newWorld } from './fixtures'

const pitched = (id: string) => ({ batting: {}, pitching: { [id]: { ...emptyPitch(), pitches: 10 } }, fieldingChances: {} }) as unknown as GameResult

test('던진 날이 이어지면 연투가 쌓이고, 하루 쉬면 끊긴다. 4일 연속은 불펜에서 뺀다', () => {
  const w = newWorld(1)
  const id = buildSide(w, w.me.teamId, w.me.level, 10).bullpen[0].id, st = w.status[id]
  const throwOn = (day: number) => afterGame(w, pitched(id), new Set(), day, createRng(1))

  throwOn(10); expect(penStreak(st, 11)).toBe(1)
  throwOn(11); expect(penStreak(st, 12)).toBe(2)
  expect(penStreak(st, 11)).toBe(1) // 더블헤더 2차전: 오늘 던진 것은 연투 일수가 아니다
  throwOn(11); expect(penStreak(st, 12)).toBe(2)
  throwOn(12); expect(penStreak(st, 13)).toBe(3)
  st.availableFromDay = 13; st.injury = null
  expect(buildSide(w, w.me.teamId, w.me.level, 13).bullpen.map(p => p.id)).not.toContain(id)
  expect(penStreak(st, 14)).toBe(0)
  throwOn(14); expect(penStreak(st, 15)).toBe(1)
})

test('시즌 80경기를 넘길 페이스인 구원 투수는 그날 불펜에서 뺀다', () => {
  const w = newWorld(1), bullpen = () => buildSide(w, w.me.teamId, w.me.level, 10).bullpen.map(p => p.id)
  const id = bullpen()[0]
  Object.assign(w.standings[clubKey(w.me.teamId, w.me.level)], { w: 50, l: 50 })
  statOf(w, id).g = 49; expect(bullpen()).toContain(id)
  statOf(w, id).g = 50; expect(bullpen()).not.toContain(id)
})
