import { expect, test } from 'vitest'
import { frontTradeAllowed } from '../../src/career/offseason'
import { newWorld, playedLog } from './fixtures'

const allowed = (w: ReturnType<typeof newWorld>) => Array.from({ length: 1000 }, () => frontTradeAllowed(w)).filter(Boolean).length

/** 작년에 팀에 온 부진한 선수(트레이드할 까닭이 있다) */
const slumping = () => { const w = newWorld(1); w.prev = { [w.me.playerId]: -2 }; w.me.teamSince = w.year - 1; return w }

test('뛴 경기가 모자라면 구단의 트레이드는 드물게만 일어난다', () => {
  const n = allowed(slumping())
  expect(n).toBeGreaterThan(60); expect(n).toBeLessThan(140)
})
test('경기를 채운 뒤에는 그대로 한다', () => {
  const w = slumping()
  playedLog(w, 20)
  expect(allowed(w)).toBe(1000)
})
