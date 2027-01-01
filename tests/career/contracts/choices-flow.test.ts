import { expect, test } from 'vitest'
import { stepDay } from '../../../src/career/career'
import { respondChoice } from '../../../src/career/choices'
import { settleContracts } from '../../../src/career/contracts'
import { ruleDecisions } from '../../../src/career/decisions'
import { openFreeAgency, signWith } from '../../../src/career/my-contract'
import { moveMe } from '../../../src/career/offseason'
import { addToForty, removeFromForty, rosterProblems } from '../../../src/career/roster'
import { MINOR_SALARY_K, SERVICE_DAYS_PER_YEAR } from '../../../src/career/rules'
import { dateOfDay } from '../../../src/career/schedule'
import { respondTrade, tradeMe } from '../../../src/career/trade'
import { clubKey, clubOf, type Contract, type World } from '../../../src/career/world'
import { TEAMS } from '../../../src/data/teams'
import { fromJson, toJson } from '../../../src/save'
import { newWorld, nextWeek, setAllRatings } from '../../support/career'

/**
 * 내 선수가 고르는 선택(outright 거부·마이너 옵트아웃·FA·QO·마이너 FA·트레이드 거부권)마다
 * 고른 뒤에도 명단 규칙이 지켜지고, 저장해 불러와도 같은 상태인지 본다. long-run은 아무것도 고르지 않아서 이 경로를 지나지 않는다.
 */
function intact(w: World) {
  expect(rosterProblems(w)).toEqual([])
  const r = fromJson(toJson(w))
  expect(r.ok).toBe(true)
  if (!r.ok) return
  // 시험용 moveMe가 등번호 소속을 갱신하지 않아 불러올 때 보정된다. 그래서 문자열 전체가 아니라 선택에 걸린 상태를 견준다
  const pick = (x: World) => JSON.stringify([x.me.teamId, x.me.level, x.me.freeAgent, x.me.choice, x.me.pendingTrade, x.me.talks, x.clubs, x.forty, x.status[x.me.playerId].contract, x.extraPicks])
  expect(pick(r.world)).toBe(pick(w))
}
const faTalks = (w: World) => w.me.talks.filter(t => t.kind === 'fa' && (t.state === 'open' || t.state === 'final'))

/** AAA의 40인 밖 선수. */
function aaa(contract: Contract, years: number, rating: number) {
  const w = newWorld(), id = w.me.playerId
  setAllRatings(w, id, rating)
  moveMe(w, 'AAA')
  removeFromForty(w, w.me.teamId, id)
  w.status[id].mlbDays = years * SERVICE_DAYS_PER_YEAR
  w.status[id].contract = contract
  return w
}

test('outright 거부: FA가 되고, 다른 팀과 계약해도 명단이 정상이며 하루가 진행된다', async () => {
  const w = aaa({ salaryK: 2000, yearsLeft: 3 }, 4, 70)
  w.me.choice = { kind: 'outright' }
  respondChoice(w, true)
  expect(w.me.freeAgent).toBe(true)
  intact(w)
  const talk = faTalks(w).find(t => t.teamId !== w.me.teamId)!
  signWith(w, talk.teamId)
  expect(w.me.teamId).toBe(talk.teamId)
  intact(w)
  await stepDay(w, { kind: 'rest' }, ruleDecisions)
  expect(w.dayIndex).toBe(1)
})

test('마이너 옵트아웃: 행사하면 FA, 안 하면 계약 그대로', () => {
  const minor: Contract = { salaryK: MINOR_SALARY_K, yearsLeft: 1, minor: true }
  const yes = aaa({ ...minor }, 6, 70)
  yes.me.choice = { kind: 'minorOptout' }
  respondChoice(yes, true)
  expect(yes.me.freeAgent).toBe(true)
  intact(yes)
  const no = aaa({ ...minor }, 6, 40)
  no.me.choice = { kind: 'minorOptout' }
  respondChoice(no, false)
  expect(no.status[no.me.playerId].contract).toEqual(minor)
  intact(no)
})

/** 서비스 7년 만료를 앞둔 40인 선수. 40인 연봉이 모두 같아 qoK = salaryK. */
function expiring() {
  const w = newWorld(), me = w.me.playerId
  setAllRatings(w, me, 70)
  addToForty(w, clubOf(w, me).split(':')[0], me)
  for (const t of TEAMS) for (const id of w.forty[t.id]) w.status[id].contract = { salaryK: 1000, yearsLeft: 5 }
  w.status[me].mlbDays = 7 * SERVICE_DAYS_PER_YEAR
  w.status[me].contract = { salaryK: 1000, yearsLeft: 1 }
  w.phase = 'offseason'; w.offseasonWeek = 1
  return w
}

test('FA·QO: 수락하면 1년 남고, 거절하고 다른 팀과 계약하면 옛 팀이 보상 지명권을 받는다', () => {
  const stay = expiring()
  settleContracts(stay)
  expect(stay.me.choice).toEqual({ kind: 'qo' })
  respondChoice(stay, true)
  expect(stay.me.freeAgent).toBe(false)
  intact(stay)

  const go = expiring(), old = go.me.teamId
  settleContracts(go)
  respondChoice(go, false)
  expect(go.me.freeAgent).toBe(true)
  intact(go)
  const talk = openFreeAgency(go).find(x => x.teamId !== old)!
  signWith(go, talk.teamId)
  expect(go.me.teamId).toBe(talk.teamId)
  expect(go.forty[talk.teamId]).toContain(go.me.playerId)
  expect(go.extraPicks).toEqual([expect.objectContaining({ teamId: old, kind: 'comp' })])
  intact(go)
})

test('마이너 FA: 거부하면 남고, 수락하면 FA 제안을 받는다', async () => {
  const w = newWorld(1), me = w.me.playerId
  for (const t of TEAMS) removeFromForty(w, t.id, me)
  w.status[me].proSeasons = 9; w.status[me].minorContract!.seasonsLeft = 0
  w.phase = 'offseason'; w.offseasonWeek = 4
  const club = clubOf(w, me)
  await nextWeek(w, ruleDecisions)
  expect(w.me.choice).toEqual({ kind: 'minorFA' })
  intact(w)

  const stay = structuredClone(w)
  respondChoice(stay, false)
  expect(clubOf(stay, me)).toBe(club)
  intact(stay)

  setAllRatings(w, me, 70)
  respondChoice(w, true)
  expect(w.me.freeAgent).toBe(true)
  intact(w)
})

/** 내 선수와 다른 구단 Y의 한 명만 맞교환할 수 있는 구도. 거부권 조항이 있다. */
function vetoWorld() {
  const w = newWorld()
  let d = 0; while (dateOfDay(d).month !== 6 || dateOfDay(d).dom !== 15) d++
  w.dayIndex = d
  const mine = w.me.teamId, y = mine === 'BOS' ? 'NYY' : 'BOS', me = w.me.playerId
  for (const t of TEAMS) w.standings[clubKey(t.id, 'MLB')] = { w: 70, l: 30, rs: 0, ra: 0 }
  w.standings[clubKey(mine, 'MLB')] = { w: 30, l: 70, rs: 0, ra: 0 }
  w.standings[clubKey(y, 'MLB')] = { w: 80, l: 20, rs: 0, ra: 0 } // Y가 가장 먼저 찾는 우승 도전 팀
  const b = w.clubs[clubKey(y, w.me.level)].find(id => w.players[id].position !== 'P')!
  w.players[b].position = w.players[me].position
  setAllRatings(w, b, 50); setAllRatings(w, me, 54); w.players[me].age = 34; w.players[b].age = 20
  w.status[me].contract = { salaryK: 1000, yearsLeft: 3, noTrade: true }
  return { w, mine, y }
}

test('트레이드 거부권: 보류된 트레이드가 저장에 남고, 수락하면 옮기고 거절하면 남는다', () => {
  const a = vetoWorld()
  expect(tradeMe(a.w)).toMatchObject({ to: a.y, pending: true })
  intact(a.w)
  expect(respondTrade(a.w, true)).toBe(true)
  expect(a.w.me.teamId).toBe(a.y)
  intact(a.w)

  const b = vetoWorld()
  tradeMe(b.w)
  expect(respondTrade(b.w, false)).toBe(false)
  expect([b.w.me.teamId, b.w.me.pendingTrade]).toEqual([b.mine, null])
  intact(b.w)
})
