import { expect, test } from 'vitest'
import { newWorld } from './fixtures'
import { clubKey } from '../../src/career/world'
import { accrueDay, settleSeason } from '../../src/career/roster'
import { fastForward } from '../../src/career/career'
import { ruleDecisions } from '../../src/career/decisions'
import { OPTION_MINOR_DAYS, OPTION_YEARS, SERVICE_DAYS_PER_YEAR } from '../../src/career/rules'

const T = 'NYY'
const setup = () => {
  const w = newWorld(1)
  const mlb = w.clubs[clubKey(T, 'MLB')]
  const f = new Set(w.forty[T])
  const aaa = w.clubs[clubKey(T, 'AAA')]
  return { w, m: mlb[0], inForty: aaa.find(id => f.has(id))!, outForty: aaa.find(id => !f.has(id))! }
}

test('하루가 지나면 MLB 선수 mlbDays +1, AAA 40인 선수 minorDays +1, 40인 밖은 그대로', () => {
  const { w, m, inForty, outForty } = setup()
  accrueDay(w)
  expect([w.status[m].mlbDays, w.status[m].seasonMlbDays, w.status[m].minorDays]).toEqual([1, 1, 0])
  expect([w.status[inForty].minorDays, w.status[inForty].mlbDays]).toEqual([1, 0])
  expect(w.status[outForty]).toMatchObject({ minorDays: 0, mlbDays: 0, seasonMlbDays: 0 })
})

test('seasonMlbDays는 172에서 멈춘다', () => {
  const { w, m } = setup()
  w.status[m].seasonMlbDays = SERVICE_DAYS_PER_YEAR; w.status[m].mlbDays = 400
  accrueDay(w)
  expect([w.status[m].seasonMlbDays, w.status[m].mlbDays]).toEqual([SERVICE_DAYS_PER_YEAR, 400])
})

test('IL 중인 MLB 선수도 서비스 일수가 쌓인다', () => {
  const { w, m } = setup()
  w.status[m].il = { sinceDay: 0, minDays: 15, long: false }
  accrueDay(w)
  expect(w.status[m].mlbDays).toBe(1)
})

test('settleSeason: 20일은 옵션 소진, 19일·40인 밖은 소진 안 함, 3에서 멈춤, 누적값 초기화', () => {
  const { w, outForty } = setup()
  const aaa = w.clubs[clubKey(T, 'AAA')].filter(id => w.forty[T].includes(id))
  const [a, b, c] = aaa
  w.status[a].minorDays = OPTION_MINOR_DAYS
  w.status[b].minorDays = OPTION_MINOR_DAYS - 1
  w.status[outForty].minorDays = 50
  w.status[c].minorDays = 99; w.status[c].optionsUsed = OPTION_YEARS
  w.status[w.clubs[clubKey(T, 'MLB')][0]].seasonMlbDays = 100
  settleSeason(w)
  expect(w.status[a].optionsUsed).toBe(1)
  expect(w.status[b].optionsUsed).toBe(0)
  expect(w.status[outForty].optionsUsed).toBe(0)
  expect(w.status[c].optionsUsed).toBe(OPTION_YEARS)
  for (const s of Object.values(w.status)) expect([s.seasonMlbDays, s.minorDays]).toEqual([0, 0])
})

test('시즌 끝 처리: 정규시즌엔 쌓이고 포스트시즌 중에는 mlbDays가 늘지 않는다', async () => {
  const w = newWorld(1)
  for (let i = 0; i < 60 && w.phase === 'season'; i++) await fastForward(w, 'seasonEnd', ruleDecisions)
  expect(w.phase).toBe('postseason')
  const sum = () => Object.values(w.status).reduce((n, s) => n + s.mlbDays, 0)
  const before = sum()
  expect(before).toBeGreaterThan(0)
  for (let i = 0; i < 60 && w.phase !== 'offseason'; i++) await fastForward(w, 'seasonEnd', ruleDecisions)
  expect(w.phase).toBe('offseason')
  expect(sum()).toBe(before)
  expect(Object.values(w.status).every(s => s.seasonMlbDays === 0)).toBe(true)
}, 30000)
