import { expect, test } from 'vitest'
import { giftPlayer } from '../../src/career/freeagents'
import { rosterProblems } from '../../src/career/roster'
import { runTrades } from '../../src/career/trade'
import { clubKey } from '../../src/career/world'
import { newWorld } from './fixtures'
import { FRONT_PROSPECT } from '../../src/career/front-prospect'
for (const p of Object.values(FRONT_PROSPECT)) Object.assign(p, { prospect: 1, protect: 0, lean: 0 })

const offseason = (seed: number) => {
  const w = newWorld(seed); w.phase = 'offseason'; w.offseasonWeek = 4
  for (const t of Object.keys(w.standings)) { const s = w.standings[t]; const i = t.charCodeAt(0) + t.charCodeAt(1); s.w = 60 + (i % 40); s.l = 162 - s.w }
  return w
}

test('giftPlayer: 선수가 받는 팀 같은 레벨로 가고, 받는 팀의 가장 약한 선수는 FA 풀로, 칸 수는 그대로', () => {
  const w = offseason(1)
  const from = 'NYY', to = 'BOS', id = w.clubs[clubKey(from, 'AA')].find(x => w.players[x].position === 'P' && x !== w.me.playerId)!
  const before = ['MLB', 'AAA', 'AA', 'A+', 'A', 'ROK'].map(l => [w.clubs[clubKey(from, l as 'AA')].length, w.clubs[clubKey(to, l as 'AA')].length])
  const gone = giftPlayer(w, from, id, to)
  expect(w.clubs[clubKey(to, 'AA')]).toContain(id)
  expect(w.clubs[clubKey(from, 'AA')]).not.toContain(id)
  expect(w.freeAgents).toContain(gone)
  expect(['MLB', 'AAA', 'AA', 'A+', 'A', 'ROK'].map(l => [w.clubs[clubKey(from, l as 'AA')].length, w.clubs[clubKey(to, l as 'AA')].length])).toEqual(before)
  expect(rosterProblems(w)).toEqual([])
})

test('AI 트레이드에 유망주 패키지가 섞이고, 명단은 늘 정상이다', () => {
  let packages = 0
  for (const seed of [1, 2, 3]) {
    const w = offseason(seed)
    for (let k = 0; k < 8; k++) {
      const n = w.news.length
      runTrades(w, 6)
      packages += w.news.slice(n).filter(x => x.text.includes('유망주')).length
      expect(rosterProblems(w)).toEqual([])
    }
  }
  expect(packages).toBeGreaterThan(0)
})
