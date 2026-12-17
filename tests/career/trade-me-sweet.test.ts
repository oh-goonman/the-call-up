import { expect, test } from 'vitest'
import { pickOwner, nextDraftYear } from '../../src/career/draft'
import { rosterProblems } from '../../src/career/roster'
import { respondTrade, tradeMe } from '../../src/career/trade'
import { clubKey, type World } from '../../src/career/world'
import { newWorld } from './fixtures'

const setAll = (w: World, id: string, v: number) => {
  const p = w.players[id]
  for (const r of [p.bat, p.pitch ?? {}] as Record<string, number>[]) for (const k of Object.keys(r)) r[k] = v
}

/** 상대 구단의 선수가 나보다 조금 낫다: 맞바꾸려면 내 구단이 값을 얹어야 한다. */
function world(vs: number, veto: boolean) {
  const w = newWorld(); w.phase = 'offseason'; w.offseasonWeek = 4
  const me = w.me.playerId, mine = w.me.teamId
  const y = mine === 'BOS' ? 'NYY' : 'BOS'
  const b = w.clubs[clubKey(y, w.me.level)].find(id => w.players[id].position !== 'P' && id !== me)!
  w.players[b].position = w.players[me].position
  setAll(w, me, 50); setAll(w, b, vs); w.players[me].age = 30; w.players[b].age = 30
  w.status[me].contract = { salaryK: 3000, yearsLeft: 2, ...(veto && { noTrade: true }) }
  return { w, mine, y, me, b }
}

test('상대가 더 좋은 선수를 내면 내 구단이 지명권·연봉 분담·현금 중 하나를 얹어 트레이드를 만든다', () => {
  let made = 0
  for (const vs of [52, 54, 56, 58, 60]) {
    const { w, y, b, me } = world(vs, false)
    const t = tradeMe(w)
    if (!t) continue
    if (t.to !== y || t.swapped !== b) continue
    const news = w.news.map(n => n.text).join('\n')
    if (/지명권|부담|현금/.test(news)) made++
    expect(w.me.playerId).toBe(me)
    expect(rosterProblems(w)).toEqual([])
  }
  expect(made).toBeGreaterThan(0)
})

test('거부권으로 보류된 트레이드는 수락할 때 얹은 지명권도 함께 넘어간다', () => {
  const { w, mine, y, b } = world(55, true), year = nextDraftYear(w)
  w.me.pendingTrade = { to: y, swapped: b, sweet: { kind: 'pick', pick: { year, round: 1, orig: mine } } }
  expect(pickOwner(w, year, 1, mine)).toBe(mine)
  const ok = respondTrade(w, true)
  expect(ok).toBe(true)
  expect(pickOwner(w, year, 1, mine)).toBe(y)
  expect(rosterProblems(w)).toEqual([])
})

test('연봉 분담이 걸린 계약은 계약 줄에 누가 몇 %를 내는지 나온다', async () => {
  const { contractLine } = await import('../../src/ui/format')
  const { w, me, mine } = world(50, false)
  w.status[me].contract = { salaryK: 5000, yearsLeft: 2, retained: { teamId: mine, pct: 0.5 } }
  expect(contractLine(w, me)).toMatch(/연봉의 50% 부담/)
})
