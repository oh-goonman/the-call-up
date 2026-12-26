import { expect, test } from 'vitest'
import { marketValue } from '../../src/career/market'
import { popularityBand, popularityProtect, popularityTradeShield, popularityValueMult } from '../../src/career/popularity'
import { protectedMove } from '../../src/career/offseason'
import { moveOf } from '../../src/career/front-move'
import { newWorld } from './fixtures'

test('인기 구간 이름: 0~19 무관심, 20~39 조금 알려짐, 40~59 관심, 60~79 인기, 80~100 스타', () => {
  expect([0, 19, 20, 39, 40, 59, 60, 79, 80, 100].map(v => popularityBand(v).label))
    .toEqual(['무관심', '무관심', '조금 알려짐', '조금 알려짐', '관심', '관심', '인기', '인기', '스타', '스타'])
})

test('몸값: 시작값 20에서는 그대로, 100이면 시장 가치 +10%. 다른 선수에게는 붙지 않는다', () => {
  const w = newWorld(1), me = w.me.playerId
  w.me.popularity = 20
  const base = marketValue(w, me)
  expect(popularityValueMult(w)).toBe(1)
  w.me.popularity = 100
  expect(popularityValueMult(w)).toBeCloseTo(1.1)
  expect(marketValue(w, me)).toBeGreaterThanOrEqual(Math.round(base * 1.09))
  const other = Object.keys(w.players).find(id => id !== me)!
  const v = marketValue(w, other); w.me.popularity = 0
  expect(marketValue(w, other)).toBe(v)
})

test('구단 보호: 40까지는 없고 100이면 강등 전 참는 폭 +3, 트레이드를 그만둘 확률 50%', () => {
  const w = newWorld(1)
  w.me.popularity = 40
  expect([popularityProtect(w), popularityTradeShield(w)]).toEqual([0, 0])
  expect(protectedMove(w).patience).toBe(moveOf(w, w.me.teamId).patience)
  w.me.popularity = 100
  expect(popularityProtect(w)).toBeCloseTo(3); expect(popularityTradeShield(w)).toBeCloseTo(0.5)
  expect(protectedMove(w).patience).toBeCloseTo(moveOf(w, w.me.teamId).patience + 3)
})
