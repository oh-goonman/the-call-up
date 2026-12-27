import { expect, test } from 'vitest'
import { newWorld, nextWeek } from '../../support/career'
import { ruleDecisions } from '../../../src/career/decisions'
import { signWith } from '../../../src/career/my-contract'
import { offerTerms, teamCap } from '../../../src/career/negotiation'
import { clearIL, addToForty, rosterProblems } from '../../../src/career/roster'
import { MIN_SALARY_K, SERVICE_DAYS_PER_YEAR } from '../../../src/career/rules'
import type { Talk, World } from '../../../src/career/world'
import { fromJson, toJson } from '../../../src/save'

/** 지금 저장해 불러온 월드와 원본에 같은 요구를 내면 결과와 상태가 같다. 협상은 역제안으로 이어진다. */
async function offerOnCopy(w: World, talk: Talk) {
  const r = fromJson(toJson(w))
  expect(r.ok).toBe(true)
  if (!r.ok) return
  const demand = { salaryK: teamCap(w, talk.teamId, talk.kind)!.salaryK, years: talk.terms.years }
  const result = await offerTerms(w, talk.teamId, demand, ruleDecisions)
  expect(await offerTerms(r.world, talk.teamId, demand, ruleDecisions)).toBe(result)
  expect(toJson(r.world)).toBe(toJson(w))
  expect(result).toBe('counter')
}

test.each([1, 2])('시드 %i: 비시즌 3번(조정 -> FA 협상 계약 -> FA 방치)', async seed => {
  const w = newWorld(seed), me = w.me.playerId, p = w.players[me]
  // 의도적인 능력치 상향: 자연 상태의 신인은 시드 1만 FA 제안을 받고 시드 2~4는 제안 없이 은퇴해 FA 협상을 검증할 수 없다. 연봉은 건드리지 않는다.
  for (const k of Object.keys(p.bat) as (keyof typeof p.bat)[]) p.bat[k] = 70
  addToForty(w, w.me.teamId, me)
  w.status[me].mlbDays = 4 * SERVICE_DAYS_PER_YEAR
  w.status[me].contract = { salaryK: MIN_SALARY_K, yearsLeft: 1 }

  for (const round of ['arbitration', 'fa', 'fa-ignored'] as const) {
    if (round !== 'arbitration') { // 서비스·잔여 연수 조작으로 FA 자격
      w.status[me].mlbDays = 6 * SERVICE_DAYS_PER_YEAR
      w.status[me].contract!.yearsLeft = 1
    }
    clearIL(w) // 시즌 끝에 풀리는 IL
    w.phase = 'offseason'; w.offseasonWeek = 0 // 시즌은 건너뛴다
    const year = w.year
    let talked = false
    while (w.phase === 'offseason') {
      const wk = w.offseasonWeek
      await nextWeek(w, ruleDecisions)
      expect(w.me.retired).toBe(false)
      if (wk >= 2) expect(rosterProblems(w)).toEqual([])
      expect(w.status[me].contract!.salaryK).toBeGreaterThanOrEqual(MIN_SALARY_K)
      expect(w.status[me].contract!.yearsLeft).toBeGreaterThanOrEqual(1)

      if (round === 'arbitration' && wk === 1) {
        const talk = w.me.talks.find(t => t.kind === 'arbitration' && t.state === 'open')!
        expect(talk).toBeDefined()
        await offerOnCopy(w, talk) // 나머지는 마감에 청문회로 간다
        talked = true
      }
      if (round !== 'arbitration' && wk === 2) {
        const offers = w.me.talks.filter(t => t.kind === 'fa' && t.state === 'open')
        console.log(`seed ${seed} ${round}: FA 제안 ${offers.length}건`)
        expect(offers.length).toBeGreaterThan(0)
        talked = true
        if (round === 'fa') {
          const talk = offers.find(t => t.teamId !== w.me.teamId) ?? offers[0]
          await offerOnCopy(w, talk)
          signWith(w, talk.teamId)
          expect(w.me.teamId).toBe(talk.teamId)
          expect(rosterProblems(w)).toEqual([])
        }
      }
    }
    expect(talked).toBe(true)
    expect(w.year).toBe(year + 1)
    expect(w.me.talks).toEqual([])
    expect(w.me.freeAgent).toBe(false)
  }
}, 180_000)
