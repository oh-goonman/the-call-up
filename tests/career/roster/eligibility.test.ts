import { stepDay } from '../../../src/career/career'
import { ruleDecisions } from '../../../src/career/decisions'
import { minorFaEligible } from '../../../src/career/minorfa'
import { seedPostseason } from '../../../src/career/postseason'
import { rule5Eligible } from '../../../src/career/rule5'
import { SERVICE_DAYS_PER_YEAR } from '../../../src/career/rules'
import { clubKey, freshStatus, SAVE_VERSION, type World } from '../../../src/career/world'
import { fromJson, toJson } from '../../../src/save'
import { newWorld } from '../../support/career'

const prospect = (w: World) => w.clubs[clubKey('LAD', 'ROK')].find(id => id !== w.me.playerId)!
const set = (w: World, id: string, age: number, proSeasons: number, mlbSeasons = 0) => {
  w.players[id].age = age; Object.assign(w.status[id], { proSeasons, mlbSeasons })
  delete w.status[id].minorContract // 예전 저장의 연차에서 입단 계약을 보정하는 사례
}

test('룰5: 18세 이하 입단은 5시즌, 19세 이상 입단은 4시즌', () => {
  const w = newWorld(1), id = prospect(w)
  set(w, id, 22, 4); expect(rule5Eligible(w, id)).toBe(false)
  set(w, id, 23, 5); expect(rule5Eligible(w, id)).toBe(true)
  set(w, id, 23, 4); expect(rule5Eligible(w, id)).toBe(true)
  set(w, id, 22, 3); expect(rule5Eligible(w, id)).toBe(false)
})

test('룰5·마이너 FA: 40인 소속이나 클럽이 없는 선수는 제외', () => {
  const w = newWorld(1), id = prospect(w)
  set(w, id, 27, 8)
  expect(rule5Eligible(w, id)).toBe(true); expect(minorFaEligible(w, id)).toBe(true)
  w.forty.NYY.push(id) // 어느 팀 40인이든
  expect(rule5Eligible(w, id)).toBe(false); expect(minorFaEligible(w, id)).toBe(false)
  w.forty.NYY.pop()
  w.clubs[clubKey('LAD', 'ROK')] = w.clubs[clubKey('LAD', 'ROK')].filter(x => x !== id)
  expect(rule5Eligible(w, id)).toBe(false); expect(minorFaEligible(w, id)).toBe(false)
})

test('예전 저장 보정: MLB 시즌을 뺀 6시즌이면 계약 만료, IL이면 제외', () => {
  const w = newWorld(1), id = prospect(w)
  set(w, id, 25, 5); expect(minorFaEligible(w, id)).toBe(false)
  set(w, id, 25, 6); expect(minorFaEligible(w, id)).toBe(true)
  set(w, id, 27, 8, 3); expect(minorFaEligible(w, id)).toBe(false)
  set(w, id, 28, 9, 3); expect(minorFaEligible(w, id)).toBe(true)
  w.status[id].il = { sinceDay: 0, minDays: 10, long: false }
  expect(minorFaEligible(w, id)).toBe(false)
})

test('새 월드의 프로 연차: AI는 max(0, 나이 − 19), 내 선수와 freshStatus는 0', () => {
  const w = newWorld(1)
  expect(freshStatus().proSeasons).toBe(0)
  for (const [id, p] of Object.entries(w.players))
    expect(w.status[id].proSeasons).toBe(id === w.me.playerId ? 0 : Math.max(0, p.age - 19))
})

test('시즌이 끝나면 모든 선수의 프로 연차가 1 늘어난다', async () => {
  const w = newWorld(1)
  const before = Object.fromEntries(Object.entries(w.status).map(([id, s]) => [id, s.proSeasons]))
  w.phase = 'postseason'; w.dayIndex = w.schedule.length
  w.postseason = { ...seedPostseason(w), round: 'done' }
  await stepDay(w, { kind: 'rest' }, ruleDecisions)
  expect(w.phase).toBe('offseason')
  for (const id of Object.keys(before)) if (w.status[id]) expect(w.status[id].proSeasons).toBe(before[id] + 1)
})

test('저장: SAVE_VERSION 10, 버전 8은 호환 안 됨, proSeasons가 숫자가 아니면 invalid', () => {
  expect(SAVE_VERSION).toBe(10)
  const w = newWorld(1), obj = JSON.parse(toJson(w))
  expect(fromJson(JSON.stringify(obj)).ok).toBe(true)
  expect(fromJson(JSON.stringify({ ...obj, version: 8 }))).toEqual({ ok: false, reason: 'version' })
  delete obj.status[prospect(w)].proSeasons
  expect(fromJson(JSON.stringify(obj))).toEqual({ ok: false, reason: 'invalid' })
  delete obj.status
  expect(fromJson(JSON.stringify(obj))).toEqual({ ok: false, reason: 'invalid' })
})

test('마이너 FA: MLB 서비스 연차가 있는 베테랑은 그만큼 뺀다', () => {
  const w = newWorld(1), id = prospect(w)
  set(w, id, 30, 11); w.status[id].mlbDays = 6 * SERVICE_DAYS_PER_YEAR
  expect(minorFaEligible(w, id)).toBe(false)
  w.status[id].mlbDays = 5 * SERVICE_DAYS_PER_YEAR
  delete w.status[id].minorContract
  expect(minorFaEligible(w, id)).toBe(true)
})
