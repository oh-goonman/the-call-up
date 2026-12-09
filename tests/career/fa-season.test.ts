import { expect, test } from 'vitest'
import { newWorld } from './fixtures'
import { clubKey, type World } from '../../src/career/world'
import { rosterProblems } from '../../src/career/roster'
import { stepDay } from '../../src/career/career'
import { advanceWeek } from '../../src/career/offseason'
import { payroll, teamBudget } from '../../src/career/market'
import { fromJson, toJson } from '../../src/save'
import { TEAMS } from '../../src/data/teams'
import { ruleDecisions } from '../../src/career/decisions'
import { FA_POOL_MAX } from '../../src/career/rules'

const rest = { kind: 'rest' } as const
const snap = (w: World) => JSON.stringify([w.freeAgents, w.forty, Object.values(w.status).map(s => s.contract)])

async function playSeason(w: World) {
  for (let day = 1; w.phase !== 'offseason' && day < 700; day++) {
    await stepDay(w, rest, ruleDecisions, { fast: true })
    if (day % 30 === 0) expect(rosterProblems(w)).toEqual([])
  }
  expect(w.phase).toBe('offseason')
}

test('계약·FA 두 시즌: 계약 부여, 풀 정리, 예산 가드, 보존, 내 선수 불가침, 저장 동등성', async () => {
  const w = newWorld(1)
  const start = Object.keys(w.players).length
  const me = w.me.playerId
  let copy: World | null = null, copyWeeks = 0
  const offseason = async (second: boolean) => {
    while (w.offseasonWeek < 1) await advanceWeek(w, ruleDecisions)
    expect(w.offseasonWeek).toBe(1)
    await advanceWeek(w, ruleDecisions) // 1주차 정산 -> 2주차
    for (const t of TEAMS) for (const id of w.forty[t.id]) {
      if (id === me) continue
      expect(w.status[id].contract?.yearsLeft).toBeGreaterThanOrEqual(1)
    }
    // 내 선수가 40인이면 계약이 유효하고, 아니면(육성 중) 기본 계약(null)
    if (TEAMS.some(t => w.forty[t.id].includes(me))) expect(w.status[me].contract?.yearsLeft).toBeGreaterThanOrEqual(1)
    else expect(w.status[me].contract).toBeNull()
    const year = w.year
    for (let i = 0; i < 20 && w.phase === 'offseason'; i++) {
      const wk = w.offseasonWeek
      const before = new Map(TEAMS.map(t => [t.id, payroll(w, t.id)]))
      if (!second && wk === 3) { const r = fromJson(toJson(w)); expect(r.ok).toBe(true); if (r.ok) { copy = r.world; copyWeeks = 0 } }
      await advanceWeek(w, ruleDecisions)
      if (copy) { await advanceWeek(copy, ruleDecisions); copyWeeks++ }
      if (wk >= 4) for (const t of TEAMS) { // 지출을 늘린 구단은 예산 안에서만(기존 초과분은 허용)
        const after = payroll(w, t.id)
        if (after > before.get(t.id)!) expect(after).toBeLessThanOrEqual(teamBudget(w, t.id))
      }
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
  await offseason(false)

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
  await offseason(true)
  expect(Object.keys(w.players).length).toBeLessThanOrEqual(start * 1.1)
  expect(TEAMS.every(t => w.clubs[clubKey(t.id, 'MLB')].length === 26)).toBe(true)
}, 600000)
