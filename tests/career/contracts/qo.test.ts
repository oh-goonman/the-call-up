import { describe, expect, it } from 'vitest'
import { settleContracts } from '../../../src/career/contracts'
import { signFreeAgent } from '../../../src/career/freeagents'
import { marketValue, salaryOf } from '../../../src/career/market'
import { qoAmount, settleQo } from '../../../src/career/qo'
import { QO_TOP_N, SERVICE_DAYS_PER_YEAR } from '../../../src/career/rules'
import { rosterProblems } from '../../../src/career/roster'
import { clubKey, type World } from '../../../src/career/world'
import { TEAMS } from '../../../src/data/teams'
import type { Decisions } from '../../../src/career/decisions'
import { newWorld, nextWeek } from '../../support/career'

/** 만료 베테랑 한 명만 정산한다. 40인 연봉을 전부 `ratio`로 정해 qoK = mv / ratio가 되게 하고, 구단이 재계약하지 않는 선수를 찾는다. */
function expire(ratio: number, used = false) {
  const base = newWorld()
  const cands = base.clubs[clubKey('NYY', 'MLB')].filter(id => id !== base.me.playerId).sort((a, b) => marketValue(base, b) - marketValue(base, a))
  const run = (id: string, used: boolean) => {
    const w = newWorld(), qo = Math.round(marketValue(w, id) / ratio)
    for (const t of TEAMS) for (const x of w.forty[t.id]) w.status[x].contract = { salaryK: qo, yearsLeft: 5 }
    w.status[id].mlbDays = 6 * SERVICE_DAYS_PER_YEAR
    w.status[id].contract!.yearsLeft = 1
    if (used) w.status[id].qoUsed = true
    const r = settleContracts(w)
    return { w, id, qo, r }
  }
  for (const id of cands) {
    if (run(id, true).r.renewed.includes(id)) continue // 구단이 재계약하는 선수(오퍼와 무관한 난수)
    const out = run(id, used)
    expect(out.w.qoK).toBe(out.qo)
    expect(rosterProblems(out.w)).toEqual([])
    return out
  }
  throw new Error('재계약되지 않는 선수가 없습니다')
}

describe('퀄리파잉 오퍼', () => {
  it('qoAmount: 40인 연봉 상위 평균', () => {
    const w = newWorld()
    const top = TEAMS.flatMap(t => w.forty[t.id]).map(id => salaryOf(w, id)).sort((a, b) => b - a).slice(0, QO_TOP_N)
    expect(qoAmount(w)).toBe(Math.round(top.reduce((s, x) => s + x, 0) / QO_TOP_N))
  })
  it('mv < qoK*1.1: 수락해 1년 qoK로 남는다', () => {
    const { w, id, qo } = expire(1)
    expect(w.status[id].contract).toEqual({ salaryK: qo, yearsLeft: 1 })
    expect(w.status[id].qoUsed).toBe(true)
    expect(w.freeAgents).not.toContain(id)
  })
  it('mv >= qoK*1.1: 거절하고 qoFrom을 달고 풀로 간다', () => {
    const { w, id } = expire(1.3)
    expect(w.freeAgents).toContain(id)
    expect(w.status[id].qoFrom).toBe('NYY')
    expect(w.status[id].qoUsed).toBe(true)
  })
  it('qoUsed 선수와 mv < qoK*0.9 선수에게는 내지 않는다', () => {
    for (const { w, id } of [expire(1.3, true), expire(0.8)]) {
      expect(w.freeAgents).toContain(id)
      expect(w.status[id].qoFrom).toBeUndefined()
    }
  })
  it('다른 팀의 계약 영입은 comp 1장, 원소속은 0장, 마이너 흡수는 qoFrom 유지', () => {
    const { w, id } = expire(1.3)
    const copy = () => JSON.parse(JSON.stringify(w)) as World
    const sign = { salaryK: 1000, yearsLeft: 1 }
    const away = copy(); signFreeAgent(away, 'BOS', id, sign, 'MLB')
    expect(away.extraPicks).toEqual([{ teamId: 'NYY', kind: 'comp', after: 2 }])
    expect(away.status[id].qoFrom).toBeUndefined()
    const home = copy(); signFreeAgent(home, 'NYY', id, sign, 'MLB')
    expect(home.extraPicks).toEqual([])
    expect(home.status[id].qoFrom).toBeUndefined()
    const minor = copy(); signFreeAgent(minor, 'BOS', id, null, 'MLB')
    expect(minor.extraPicks).toEqual([])
    expect(minor.status[id].qoFrom).toBe('NYY')
  })
  it('내 팀이 지명권을 받으면 뉴스', () => {
    const w = newWorld(), id = w.forty.NYY[0]
    w.status[id].qoFrom = w.me.teamId
    settleQo(w, id, TEAMS.find(t => t.id !== w.me.teamId)!.id, 10_000)
    expect(w.news.at(-1)!.text).toBe(`${w.players[id].name} 선수의 이적 보상으로 드래프트 지명권을 받았습니다`)
  })
  it('새 시즌이 시작되면 qoFrom이 없다', async () => {
    const w = newWorld(), id = w.forty.NYY.find(x => x !== w.me.playerId)!
    w.phase = 'offseason'; w.offseasonWeek = 19
    w.status[id].qoFrom = 'NYY'
    await nextWeek(w, {} as Decisions)
    expect(w.year).toBe(2028)
    expect(Object.values(w.status).filter(s => s.qoFrom !== undefined)).toEqual([])
  })
})
