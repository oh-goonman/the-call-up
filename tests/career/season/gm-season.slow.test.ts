import { expect, test } from 'vitest'
import { newWorld, nextWeek, REST } from '../../support/career'
import { clubKey, type World } from '../../../src/career/world'
import { rosterProblems } from '../../../src/career/roster'
import { runTrades } from '../../../src/career/trade'
import { stepDay } from '../../../src/career/career'
import { dfa } from '../../../src/career/waivers'
import { dateOfDay } from '../../../src/career/schedule'
import { DFA_DAYS, TRADE_DEADLINE } from '../../../src/career/rules'
import { fromJson, toJson } from '../../../src/save'
import { LEVELS, TEAMS } from '../../../src/data/teams'
import { ruleDecisions } from '../../../src/career/decisions'
import { FRONT_PROSPECT } from '../../../src/career/front-prospect'
for (const p of Object.values(FRONT_PROSPECT)) Object.assign(p, { prospect: 1, protect: 0, lean: 0 })

const orgs = (w: World) => TEAMS.map(t => LEVELS.flatMap(l => w.clubs[clubKey(t.id, l)]).sort().join(','))
const aiMlb = (w: World) => w.clubs[clubKey(TEAMS.find(t => t.id !== w.me.teamId)!.id, 'MLB')].filter(id => id !== w.me.playerId && w.status[id].il === null)[0]

test('구단 운영 AI 한 시즌: DFA 발생·웨이버 7일 이내 결판, 마감 뒤 트레이드 없음, 비시즌 1주 정산', async () => {
  const w = newWorld(1)
  const dfaIds = new Set<string>()
  let deadlineChecked = false, early = orgs(w), tradedEarly = false
  for (let day = 1; w.phase !== 'offseason' && day < 600; day++) {
    await stepDay(w, REST, ruleDecisions, { fast: true })
    for (const x of w.waivers) dfaIds.add(x.id)
    expect(w.waivers.every(x => w.dayIndex - x.sinceDay < DFA_DAYS + 1)).toBe(true)
    if (w.phase === 'season') {
      const d = dateOfDay(w.dayIndex), open = d.month < TRADE_DEADLINE.month || (d.month === TRADE_DEADLINE.month && d.dom <= TRADE_DEADLINE.day)
      if (open) { if (orgs(w).join('|') !== early.join('|')) tradedEarly = true }
      else if (!deadlineChecked) { // 마감 뒤 웨이버 청구는 합법이라 조직 구성 비교 대신 트레이드 함수가 아무것도 안 하는지 본다
        deadlineChecked = true
        const before = orgs(w)
        expect(runTrades(w)).toEqual([])
        expect(orgs(w)).toEqual(before)
      }
    }
    if (day % 30 === 0) expect(rosterProblems(w)).toEqual([])
  }
  expect(dfaIds.size).toBeGreaterThan(0) // 구단 운영 AI가 실제로 DFA한다
  expect(tradedEarly).toBe(true)
  expect(deadlineChecked).toBe(true)
  expect(w.phase).toBe('offseason')
  expect(rosterProblems(w)).toEqual([])
  for (const t of TEAMS) {
    expect(w.clubs[clubKey(t.id, 'MLB')]).toHaveLength(26)
    expect(w.clubs[clubKey(t.id, 'MLB')].every(id => w.status[id].il === null)).toBe(true)
  }

  const r = fromJson(toJson(w))
  expect(r.ok).toBe(true)
  if (r.ok) {
    expect(r.world.waivers).toEqual(w.waivers)
    expect(r.world.forty).toEqual(w.forty)
    expect(rosterProblems(r.world)).toEqual([])
  }

  // 비시즌 진입 시점에 대기 중인 웨이버를 하나 만들어 두면 1주차에 결판난다
  while (w.offseasonWeek < 1) await nextWeek(w, ruleDecisions)
  expect(w.offseasonWeek).toBe(1)
  const id = aiMlb(w)
  dfa(w, TEAMS.find(t => w.clubs[clubKey(t.id, 'MLB')].includes(id))!.id, id)
  expect(w.waivers).toHaveLength(1)
  const year = w.year
  for (let i = 0; i < 20 && w.phase === 'offseason'; i++) {
    const wk = w.offseasonWeek
    await nextWeek(w, ruleDecisions)
    if (wk === 1) expect(w.waivers).toEqual([])
    else expect(rosterProblems(w)).toEqual([])
  }
  expect(w.phase).toBe('season')
  expect(w.year).toBe(year + 1)
  expect(w.waivers).toEqual([])
}, 240000)

test('웨이버 대기 중 저장·불러오기: 이후 진행이 원본과 같다', async () => {
  const w = newWorld(2)
  for (let i = 0; i < 3; i++) await stepDay(w, REST, ruleDecisions, { fast: true })
  const id = aiMlb(w)
  dfa(w, TEAMS.find(t => w.clubs[clubKey(t.id, 'MLB')].includes(id))!.id, id)
  const r = fromJson(toJson(w))
  expect(r.ok).toBe(true)
  if (!r.ok) return
  const b = r.world
  expect(b.waivers).toEqual(w.waivers)
  for (let i = 0; i < DFA_DAYS + 6; i++) {
    await stepDay(w, REST, ruleDecisions, { fast: true })
    await stepDay(b, REST, ruleDecisions, { fast: true })
    expect(b.waivers).toEqual(w.waivers)
    expect(b.forty).toEqual(w.forty)
    expect(orgs(b)).toEqual(orgs(w))
  }
  expect(w.waivers).toEqual([])
  expect(rosterProblems(b)).toEqual([])
}, 120000)
