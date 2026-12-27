import { ruleDecisions } from '../../../src/career/decisions'
import { intake, runAmateurDraft, runIntlSigning, slotBonusK } from '../../../src/career/draft'
import { salaryOf } from '../../../src/career/market'
import { initializeMinorContracts, minorContractOf, settleMinorContracts } from '../../../src/career/minor-contract'
import { minorFaEligible } from '../../../src/career/minorfa'
import { openFreeAgency } from '../../../src/career/my-contract'
import { offerTerms, openTalk } from '../../../src/career/negotiation'
import { moveMe } from '../../../src/career/offseason'
import { addToForty, bestMinor, canSendDown, recallWait, recordOption, removeFromForty } from '../../../src/career/roster'
import { rule5Eligible } from '../../../src/career/rule5'
import { MINOR_LEVEL_SALARY_K, MINOR_SALARY_K, MIN_SALARY_K } from '../../../src/career/rules'
import { clubKey } from '../../../src/career/world'
import { LEVELS } from '../../../src/data/teams'
import { createRng } from '../../../src/sim/rng'
import { fromJson, toJson } from '../../../src/save'
import { contractLine, recallLine } from '../../../src/ui/format'
import { newWorld } from '../../support/career'

test('레벨별 연봉, 40인 마이너 60K, MLB 780K, 기존 보장 계약', () => {
  const w = newWorld(), team = w.me.teamId
  for (const level of LEVELS) {
    const id = w.clubs[clubKey(team, level)][0]
    w.status[id].contract = null
    if (level === 'MLB') expect(salaryOf(w, id)).toBe(780)
    else {
      removeFromForty(w, team, id)
      expect(salaryOf(w, id)).toBe(MINOR_LEVEL_SALARY_K[level])
      addToForty(w, team, id)
      expect(salaryOf(w, id)).toBe(MINOR_SALARY_K)
    }
    w.status[id].contract = { salaryK: 1200, yearsLeft: 2 }
    expect(salaryOf(w, id)).toBe(1200)
  }
})

test.each([false, true])('옵션 강등 뒤 재승격 경계와 저장 복원: 투수 %s', pitcher => {
  const w = newWorld(1, pitcher ? { position: 'P', pitchStyles: { s1: 'power', s2: 'aggressive', s3: 'strikeout' } } : {})
  const id = w.me.playerId, days = pitcher ? 15 : 10
  moveMe(w, 'MLB'); moveMe(w, 'AAA')
  expect(w.status[id].optionAssignment).toEqual({ year: w.year, day: 0, count: 1 })
  expect(recallWait(w, id)).toBe(days)
  expect(recallLine(w, id)).toContain(`${days}일 남음`)
  expect(() => moveMe(w, 'MLB')).toThrow('체류')
  w.dayIndex = days - 1
  expect(recallWait(w, id)).toBe(1)
  const loaded = fromJson(toJson(w))
  expect(loaded.ok).toBe(true)
  if (loaded.ok) expect(recallWait(loaded.world, id)).toBe(1)
  w.dayIndex++
  expect(recallWait(w, id)).toBe(0)
  moveMe(w, 'MLB')
  expect(w.me.level).toBe('MLB')
})

test('시즌 5회 옵션 한도는 연수가 남아도 적용되고 다음 해 초기화', () => {
  const w = newWorld(), id = w.me.playerId
  moveMe(w, 'MLB')
  for (let n = 0; n < 5; n++) recordOption(w, w.me.teamId, id)
  expect(canSendDown(w, id)).toEqual({ ok: false, reason: 'option' })
  expect(() => moveMe(w, 'AAA', true)).toThrow()
  w.year++
  expect(canSendDown(w, id)).toEqual({ ok: true })
  recordOption(w, w.me.teamId, id)
  expect(w.status[id].optionAssignment!.count).toBe(1)
})

test('실제 승강 다섯 번 뒤 여섯 번째 강등은 막힌다', () => {
  const w = newWorld(), id = w.me.playerId
  moveMe(w, 'MLB')
  for (let n = 1; n <= 5; n++) {
    expect(moveMe(w, 'AAA')).toBe(true)
    expect(w.status[id].optionAssignment!.count).toBe(n)
    w.dayIndex += 10
    expect(moveMe(w, 'MLB')).toBe(true)
  }
  expect(() => moveMe(w, 'AAA')).toThrow()
  expect(w.me.level).toBe('MLB')
})

test('일반 콜업은 대기 기간을 지키고 부상 대체 콜업은 예외', () => {
  const w = newWorld(), team = w.me.teamId
  for (const id of w.clubs[clubKey(team, 'AAA')]) w.status[id].optionAssignment = { year: w.year, day: w.dayIndex, count: 1 }
  expect(bestMinor(w, team, true, undefined, true)).toBeNull()
  expect(bestMinor(w, team, true, undefined, true, false, true)).not.toBeNull()
})

test('40인에 있었던 해는 계약을 차감하지 않고 이후 남은 시즌부터 계산', () => {
  const w = newWorld(), id = w.me.playerId, c = minorContractOf(w, id)
  expect(c.seasonsLeft).toBe(6)
  settleMinorContracts(w); settleMinorContracts(w)
  expect(c.seasonsLeft).toBe(5)
  w.year++; addToForty(w, w.me.teamId, id); removeFromForty(w, w.me.teamId, id)
  settleMinorContracts(w)
  expect(c.seasonsLeft).toBe(5)
  for (let n = 0; n < 5; n++) { w.year++; settleMinorContracts(w) }
  expect(minorFaEligible(w, id)).toBe(true)
  expect(contractLine(w, id)).toBe('마이너 계약 만료')
})

test('기존 저장은 입단 연도·나이를 보정하고 저장 버전을 유지', () => {
  const w = newWorld(), id = w.me.playerId
  w.status[id].proSeasons = 4; w.players[id].age = 22
  for (const st of Object.values(w.status)) delete st.minorContract
  const result = fromJson(toJson(w))
  expect(result.ok).toBe(true)
  if (!result.ok) return
  expect(result.world.version).toBe(w.version)
  expect(result.world.status[id].minorContract).toMatchObject({ entryYear: w.year - 4, entryAge: 18, seasonsLeft: 2 })
  const before = toJson(result.world)
  initializeMinorContracts(result.world)
  expect(toJson(result.world)).toBe(before)
})

test('룰5는 현재 나이를 바꿔도 입단 나이로 4/5년을 구분', () => {
  const w = newWorld(), id = w.me.playerId, c = minorContractOf(w, id)
  w.status[id].proSeasons = 4; c.entryAge = 18; w.players[id].age = 30
  expect(rule5Eligible(w, id)).toBe(false)
  w.status[id].proSeasons = 5
  expect(rule5Eligible(w, id)).toBe(true)
  w.status[id].proSeasons = 4; c.entryAge = 19
  expect(rule5Eligible(w, id)).toBe(true)
})

test('드래프트·국제 입단 신인은 6시즌 계약과 계약금 기록', () => {
  const w = newWorld()
  for (const pick of runAmateurDraft(w)) {
    expect(w.status[pick.id].minorContract).toMatchObject({ entryYear: w.year, entryAge: w.players[pick.id].age, seasonsLeft: 6, bonusK: slotBonusK(pick.pick) })
  }
  for (const p of runIntlSigning(w)) expect(w.status[p.id].minorContract!.bonusK).toBeGreaterThan(0)
  w.phase = 'offseason'
  const [id] = intake(w, createRng(7), w.me.teamId, [{ nationality: 'KOR', age: 16, mean: 30 }], new Set())
  expect(w.status[id].minorContract!.entryYear).toBe(w.year + 1)
})

test('10년 요구는 실제 합의 가능하고 구단 첫 제안은 7년 이하', async () => {
  const w = newWorld(), id = w.me.playerId, team = w.me.teamId
  w.players[id].age = 24
  for (const ids of Object.values(w.forty)) for (const p of ids) w.status[p].contract = { salaryK: MIN_SALARY_K, yearsLeft: 1 }
  const talk = openTalk(w, 'extension', team, null)!
  expect(talk.terms.years).toBeLessThanOrEqual(7)
  for (let n = 0; n < 3 && talk.state === 'open'; n++) await offerTerms(w, team, { years: 10, salaryK: MIN_SALARY_K }, ruleDecisions)
  expect(talk.state).toBe('agreed')
  expect(w.status[id].contract!.yearsLeft).toBe(11) // 시즌 중 연장은 올해 정산분을 더한다
})

test('마이너 1~2년 제안은 결정적이고 젊고 좋은 선수의 2년 비중이 높다', () => {
  const w = newWorld(), id = w.me.playerId
  for (const [key, ids] of Object.entries(w.clubs)) if (key.endsWith(':MLB')) for (const p of ids) for (const k of Object.keys(w.players[p].bat) as (keyof typeof w.players[string]['bat'])[]) w.players[p].bat[k] = 99
  const count = (age: number, rating: number) => {
    w.players[id].age = age
    for (const k of Object.keys(w.players[id].bat) as (keyof typeof w.players[string]['bat'])[]) w.players[id].bat[k] = rating
    let two = 0
    for (let year = 2030; year < 2050; year++) {
      w.year = year; w.me.talks = []
      const offers = openFreeAgency(w)
      expect(offers.length).toBe(3)
      expect(offers.every(t => t.terms.minor && [1, 2].includes(t.terms.years))).toBe(true)
      const terms = offers.map(t => t.terms)
      w.me.talks = []
      expect(openFreeAgency(w).map(t => t.terms)).toEqual(terms)
      two += terms.filter(t => t.years === 2).length
    }
    return two
  }
  expect(count(21, 48)).toBeGreaterThan(count(34, 43))
})
