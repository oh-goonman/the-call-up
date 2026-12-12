import { expect, test } from 'vitest'
import { applyFront } from '../../src/career/offseason'
import { clubKey, type World } from '../../src/career/world'
import { newWorld, pitcherInput, playedLog } from './fixtures'

const move = (w: World, m: 'promote' | 'demote') => { const before = w.me.level; applyFront(w, m, '', () => {}); return w.me.level !== before }

test('타자는 지금 레벨에서 20경기를 뛰어야 승격·강등된다', () => {
  for (const m of ['promote', 'demote'] as const) {
    const w = newWorld(1, { age: 23 })
    expect(move(w, m)).toBe(false)
    playedLog(w, 19)
    expect(move(w, m)).toBe(false)
    playedLog(w, 20)
    expect(move(w, m)).toBe(true)
  }
})

test('투수는 5경기', () => {
  const w = newWorld(1, { ...pitcherInput, age: 23 })
  playedLog(w, 4)
  expect(move(w, 'promote')).toBe(false)
  playedLog(w, 5)
  expect(move(w, 'promote')).toBe(true)
})

test('안 뛴 경기와 다른 클럽·지난 해 기록은 세지 않는다', () => {
  const w = newWorld(1, { age: 23 })
  playedLog(w, 30, { played: false })
  expect(move(w, 'promote')).toBe(false)
  playedLog(w, 30, { club: clubKey(w.me.teamId, 'A') })
  expect(move(w, 'promote')).toBe(false)
  playedLog(w, 30, { y: w.year - 1 })
  expect(move(w, 'promote')).toBe(false)
})
