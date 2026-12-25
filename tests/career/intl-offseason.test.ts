import { expect, test } from 'vitest'
import { advanceWeek } from '../../src/career/career'
import { ruleDecisions } from '../../src/career/decisions'
import { concludeIntl, respondIntl } from '../../src/career/intl/offseason'
import { INTL } from '../../src/career/rules'
import type { World } from '../../src/career/world'
import { newWorld } from './fixtures'

const at = (week: number, year = 2027) => { const w = newWorld(1); w.phase = 'offseason'; w.year = year; w.offseasonWeek = week; return w }
/** 내 선수를 반드시 뽑히게 한다 */
const star = (w: World) => { Object.assign(w.players[w.me.playerId].bat, { contact: 99, power: 99, eye: 99, speed: 99, fielding: 99, arm: 99 }); w.forty[w.me.teamId] = w.forty[w.me.teamId].filter(id => id !== w.me.playerId) }

test('뽑히면 답하기 전에는 주가 넘어가지 않는다', async () => {
  const w = at(1); star(w)
  const events = await advanceWeek(w, ruleDecisions)
  expect([w.offseasonWeek, w.intl?.stage]).toEqual([1, 'invite'])
  expect(events.map(e => e.text)).toContain('대표팀에 발탁됐습니다')
  await advanceWeek(w, ruleDecisions)
  expect(w.offseasonWeek).toBe(1)
})

test('거절하면 인기도 -2, 대회는 뒤에서 끝나고 비시즌이 이어진다', async () => {
  const w = at(1); star(w); w.me.popularity = 50; await advanceWeek(w, ruleDecisions)
  respondIntl(w, false)
  expect([w.me.popularity, w.intl, w.me.intl ?? []]).toEqual([48, undefined, []])
  expect(w.news.at(-1)!.text).toMatch(/^프리미어12 우승: /)
  expect(w.news.at(-1)!.turning).toBeUndefined()
  await advanceWeek(w, ruleDecisions)
  expect(w.offseasonWeek).toBe(2)
})

test('참가하면 인기도 +3, 성적에 따라 더 오르고 전환점 소식이 남는다', async () => {
  const w = at(1); star(w); w.me.popularity = 50; await advanceWeek(w, ruleDecisions)
  respondIntl(w, true)
  expect([w.me.popularity, w.intl!.stage]).toEqual([53, 'play'])
  expect(w.news.at(-1)).toMatchObject({ turning: true })
  concludeIntl(w)
  const rec = w.me.intl![0]
  const bonus = rec.result === 'champion' ? INTL.popChampion : rec.result === 'runnerUp' ? INTL.popRunnerUp : 0
  expect(w.me.popularity).toBe(53 + bonus)
  expect(w.intl).toBeUndefined()
})

test('WBC에 참가하면 누적 피로가 30 더 남은 채 시즌을 시작한다', async () => {
  const w = at(17, 2029); star(w)
  await advanceWeek(w, ruleDecisions); respondIntl(w, true); concludeIntl(w)
  while (w.phase === 'offseason') await advanceWeek(w, ruleDecisions)
  expect([w.year, w.phase, w.status[w.me.playerId].fatigue]).toEqual([2030, 'season', 0])
  expect(w.status[w.me.playerId].wear).toBeGreaterThanOrEqual(30)
  expect(w.intlTired).toBeUndefined()
})

test('은퇴한 선수나 부상 선수에게는 발탁이 오지 않고 주가 넘어간다', async () => {
  const w = at(1); star(w)
  w.status[w.me.playerId].injury = { name: 'x', daysLeft: 200, spec: { name: 'x', severity: 'major', minDays: 100, maxDays: 300 } }
  await advanceWeek(w, ruleDecisions)
  expect([w.offseasonWeek, w.intl]).toEqual([2, undefined])
})

test('대회가 없는 해는 그대로다', async () => {
  const w = at(1, 2028); await advanceWeek(w, ruleDecisions)
  expect([w.offseasonWeek, w.intl]).toEqual([2, undefined])
})
