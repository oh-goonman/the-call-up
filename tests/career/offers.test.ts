import { expect, test } from 'vitest'
import { entryOffers, teamStrength } from '../../src/career/offers'
import { overall } from '../../src/career/overall'
import { INTL_BONUS_MAX_K, INTL_BONUS_MIN_K } from '../../src/career/rules'
import { clubKey, createWorld } from '../../src/career/world'
import { TEAMS } from '../../src/data/teams'
import { hitterInput, newWorld } from './fixtures'

const usa = { ...hitterInput, nationality: 'USA' as const, age: 20 }
const old = { ...hitterInput, age: 30 }

test('국제 계약과 자유계약은 서로 다른 세 구단이 제안하고, 드래프트는 제안이 없다', () => {
  const intl = entryOffers({ seed: 1, me: hitterInput })
  expect(new Set(intl.map(o => o.teamId)).size).toBe(3)
  expect(entryOffers({ seed: 1, me: hitterInput })).toEqual(intl)
  for (const o of intl) { expect(o.bonusK).toBeGreaterThanOrEqual(INTL_BONUS_MIN_K); expect(o.bonusK).toBeLessThanOrEqual(INTL_BONUS_MAX_K) }
  expect(entryOffers({ seed: 1, me: old }).map(o => o.bonusK)).toEqual([0, 0, 0])
  expect(entryOffers({ seed: 1, me: usa })).toEqual([])
})
test('고른 구단에 그 계약금으로 입단한다. 제안하지 않은 구단은 고를 수 없다', () => {
  const offers = entryOffers({ seed: 2, me: hitterInput })
  const w = createWorld({ seed: 2, me: hitterInput, teamId: offers[1].teamId })
  expect([w.me.teamId, w.me.entry.bonusK]).toEqual([offers[1].teamId, offers[1].bonusK])
  expect(w.clubs[clubKey(offers[1].teamId, w.me.level)]).toContain(w.me.playerId)
  const other = TEAMS.find(t => !offers.some(o => o.teamId === t.id))!.id
  expect(() => createWorld({ seed: 2, me: hitterInput, teamId: other })).toThrow()
}, 60000)
test('내 포지션이 얇은 구단이 더 자주 제안한다', () => {
  let offered = 0, all = 0
  for (let seed = 1; seed <= 8; seed++) {
    const offers = entryOffers({ seed, me: hitterInput })
    const w = createWorld({ seed, me: hitterInput })
    const best = (t: string) => Math.max(0, ...w.clubs[clubKey(t, w.me.level)].filter(id => id !== w.me.playerId && w.players[id].position === 'SS').map(id => overall(w.players[id])))
    offered += offers.reduce((s, o) => s + (o.rival ?? 0), 0) / offers.length
    all += TEAMS.reduce((s, t) => s + best(t.id), 0) / TEAMS.length
  }
  expect(offered).toBeLessThan(all)
}, 120000)
test('첫 지명 순서는 전력이 약한 구단부터다', () => {
  const w = newWorld(1), power = (ids: string[]) => ids.reduce((s, t) => s + teamStrength(w.players, w.clubs, t), 0) / ids.length
  expect(power(w.draftOrder.slice(0, 10))).toBeLessThan(power(w.draftOrder.slice(-10)))
})
test('전력은 순위로, 타선·투수진은 메이저 평균 종합으로 보여 준다', () => {
  const w = createWorld({ seed: 3, me: hitterInput })
  const avg = (team: string, pitchers?: boolean) => {
    const xs = w.clubs[clubKey(team, 'MLB')].filter(id => id !== w.me.playerId && (pitchers === undefined || (w.players[id].position === 'P') === pitchers)).map(id => overall(w.players[id]))
    return xs.reduce((a, b) => a + b, 0) / xs.length
  }
  for (const o of entryOffers({ seed: 3, me: hitterInput })) {
    expect([o.bat, o.arm]).toEqual([Math.round(avg(o.teamId, false)), Math.round(avg(o.teamId, true))])
    expect(o.rank).toBe(1 + TEAMS.filter(t => avg(t.id) > avg(o.teamId)).length)
  }
}, 60000)
