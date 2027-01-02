import { expect, test, vi } from 'vitest'
import { newWorld, nextWeek, REST } from '../../support/career'
import { clubKey, type World } from '../../../src/career/world'
import { addToForty, rosterProblems } from '../../../src/career/roster'
import { stepDay } from '../../../src/career/career'
import { salaryOf } from '../../../src/career/market'
import { fromJson, toJson } from '../../../src/save'
import { TEAMS } from '../../../src/data/teams'
import { ruleDecisions } from '../../../src/career/decisions'
import { FA_POOL_MAX, MINOR_SALARY_K, MIN_SALARY_K, SERVICE_DAYS_PER_YEAR } from '../../../src/career/rules'

// FA 영입 단계만 떼어 구단별 연봉 총액 변화를 기록한다(같은 주의 트레이드가 비교를 흐리지 않게).
const faLog: { teamId: string; before: number; after: number; budget: number; final: boolean }[] = []
vi.mock('../../../src/career/gm-ai', async orig => {
  const m = await orig<typeof import('../../../src/career/gm-ai')>()
  const mk = await import('../../../src/career/market')
  const { TEAMS: T } = await import('../../../src/data/teams')
  return {
    ...m,
    runFreeAgency: (w: World, o?: { final?: boolean }) => {
      const before = T.map(t => mk.payroll(w, t.id)), budgets = T.map(t => mk.effectiveBudget(w, t.id))   // 예산은 영입 전에 본다(영입으로 전력이 바뀌면 예산 배수도 바뀐다)
      const r = m.runFreeAgency(w, o)
      T.forEach((t, i) => faLog.push({ teamId: t.id, before: before[i], after: mk.payroll(w, t.id), budget: budgets[i], final: !!o?.final }))
      return r
    },
  }
})

const snap = (w: World) => JSON.stringify([w.freeAgents, w.forty, Object.values(w.status).map(s => s.contract)])

async function playSeason(w: World) {
  for (let day = 1; w.phase !== 'offseason' && day < 700; day++) {
    await stepDay(w, REST, ruleDecisions, { fast: true })
    if (day % 30 === 0) expect(rosterProblems(w)).toEqual([])
  }
  expect(w.phase).toBe('offseason')
}

test('계약·FA 세 시즌(내 선수 40인): 계약 부여, 풀 정리, 예산 가드, 보존, 내 선수 불가침, 저장 동등성', async () => {
  const w = newWorld(1)
  const me0 = w.me.playerId
  addToForty(w, w.me.teamId, me0) // 서비스 4년차(조정 대상) 40인 선수
  w.status[me0].mlbDays = 4 * SERVICE_DAYS_PER_YEAR
  w.status[me0].contract = { salaryK: MIN_SALARY_K, yearsLeft: 1 }
  const start = Object.keys(w.players).length
  const me = w.me.playerId
  let copy: World | null = null, copyWeeks = 0
  const offseason = async (first: boolean) => {
    while (w.offseasonWeek < 1) await nextWeek(w, ruleDecisions)
    expect(w.offseasonWeek).toBe(1)
    await nextWeek(w, ruleDecisions) // 1주차 정산 -> 2주차
    for (const t of TEAMS) for (const id of w.forty[t.id]) {
      if (id === me) continue
      expect(w.status[id].contract?.yearsLeft).toBeGreaterThanOrEqual(1)
    }
    // 내 선수는 40인이고 서비스가 있으니 유효한 계약이 있다(최저 이상, 1년 이상)
    expect(TEAMS.some(t => w.forty[t.id].includes(me))).toBe(true)
    expect(w.status[me].contract!.salaryK).toBeGreaterThanOrEqual(MIN_SALARY_K)
    expect(w.status[me].contract!.yearsLeft).toBeGreaterThanOrEqual(1)
    const year = w.year
    for (let i = 0; i < 20 && w.phase === 'offseason'; i++) {
      const wk = w.offseasonWeek
      if (first && wk === 3) { const r = fromJson(toJson(w)); expect(r.ok).toBe(true); if (r.ok) { copy = r.world; copyWeeks = 0 } }
      await nextWeek(w, ruleDecisions)
      if (first && copy) { await nextWeek(copy, ruleDecisions); copyWeeks++ }
      for (const l of faLog) if (l.after > l.before && !l.final) expect(l.after, JSON.stringify({ ...l, cash: w.cash?.[l.teamId], wk, y: w.year })).toBeLessThanOrEqual(l.budget + (w.cash?.[l.teamId] ?? 0)) // FA 영입으로 지출을 늘린 구단은 예산(트레이드로 받은 현금 포함) 안에서만(기존 초과분은 허용). 마지막 주의 마이너 흡수는 예산과 무관하게 일어나므로(설계) 그 주는 보지 않는다
      if (wk >= 3) expect(faLog.length).toBeGreaterThan(0)
      faLog.length = 0
      if (wk >= 2) expect(rosterProblems(w)).toEqual([])
      for (const t of TEAMS) for (const id of w.forty[t.id]) expect(salaryOf(w, id)).toBeGreaterThanOrEqual(w.clubs[clubKey(t.id, 'MLB')].includes(id) ? MIN_SALARY_K : MINOR_SALARY_K)
      expect(w.freeAgents).not.toContain(me)
      expect(w.players[me]).toBeDefined()
    }
    expect(w.phase).toBe('season')
    expect(w.year).toBe(year + 1)
    expect(w.freeAgents.length).toBeLessThanOrEqual(FA_POOL_MAX)
    expect(w.waivers).toEqual([])
    expect(rosterProblems(w)).toEqual([])
  }

  await playSeason(w)
  await offseason(true)

  // 3주차에 저장한 월드를 같은 횟수 진행시킨 결과가 원본(첫 비시즌 끝)과 같다
  expect(copyWeeks).toBeGreaterThan(0)
  expect(snap(copy!)).toBe(snap(w))

  const r = fromJson(toJson(w))
  expect(r.ok).toBe(true)
  if (r.ok) {
    expect(r.world.freeAgents).toEqual(w.freeAgents)
    expect(Object.values(r.world.status).map(s => s.contract)).toEqual(Object.values(w.status).map(s => s.contract))
  }

  await playSeason(w)
  await offseason(false)
  await playSeason(w)
  await offseason(false)
  expect(Object.keys(w.players).length).toBeLessThanOrEqual(start * 1.1)
  expect(TEAMS.every(t => w.clubs[clubKey(t.id, 'MLB')].filter(x => w.status[x].il === null).length === 26)).toBe(true)
}, 1_200_000)
