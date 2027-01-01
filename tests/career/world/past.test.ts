import { expect, test } from 'vitest'
import { createCareer } from '../../../src/career/late-entry'
import { seedPast } from '../../../src/career/past'
import { SERVICE_DAYS_PER_YEAR } from '../../../src/career/rules'
import { createWorld, type World } from '../../../src/career/world'
import { hitterInput } from '../../support/career'

const input = { seed: 5, me: { ...hitterInput, nationality: 'USA' as const }, late: true }
const seeded = (): World => { const w = createWorld(input); seedPast(w); return w }
const w = seeded()
const years = Object.values(w.pendingYears!)
const linesOf = (id: string) => years.flatMap(a => (a.lines[id] ?? []).map(l => ({ ...l, year: a.year })))

test('같은 시드면 같은 기록을 만들고 월드 난수는 건드리지 않는다', () => {
  const again = seeded()
  expect(JSON.stringify(again.pendingYears)).toBe(JSON.stringify(w.pendingYears))
  expect(again.rngState).toBe(createWorld(input).rngState)
})

test('지난 해만 만들고 내 선수의 기록은 없다. 최근 세 해는 평가에 쓴다', () => {
  expect(years.every(a => a.year < w.year)).toBe(true)
  expect(linesOf(w.me.playerId)).toEqual([])
  expect(w.recentYears!.map(a => a.year)).toEqual([w.year - 3, w.year - 2, w.year - 1])
  expect(Object.values(w.history!).flat().every(([year]) => year >= w.year - 3 && year < w.year)).toBe(true)
})

test('기록 항목은 앞뒤가 맞는다', () => {
  for (const a of years) for (const rows of Object.values(a.lines)) for (const { stat } of rows) {
    const b = stat.bat, p = stat.pitch
    expect(b.h).toBeGreaterThanOrEqual(b.d + b.t + b.hr)
    expect(b.ab).toBeGreaterThanOrEqual(b.h + b.k)
    expect(b.pa).toBe(b.ab + b.bb + b.hbp + b.sf + b.sh)
    expect(b.r).toBeGreaterThanOrEqual(b.hr)
    expect(p.h).toBeGreaterThanOrEqual(p.hr)
    expect(p.r).toBeGreaterThanOrEqual(p.hr)
    expect(p.ur ?? 0).toBeGreaterThanOrEqual(0)
    expect(p.r - (p.ur ?? 0)).toBeGreaterThanOrEqual(p.hr)
    expect(p.outs + p.h + p.bb + p.hbp).toBeLessThanOrEqual(p.bf + Math.round((p.h + p.bb + p.hbp) * 0.25))
    expect(p.w + p.l).toBeLessThanOrEqual(stat.g)
    expect(Object.values(b).every(v => v >= 0) && Object.values(p).every(v => v >= 0)).toBe(true)
  }
})

test('서비스 일수가 있는 선수는 메이저 기록이, 긴 경력은 여러 해가 있다', () => {
  const ids = Object.keys(w.players).filter(id => id !== w.me.playerId)
  const served = ids.filter(id => w.status[id].mlbDays >= SERVICE_DAYS_PER_YEAR)
  const withMlb = served.filter(id => linesOf(id).some(l => l.level === 'MLB'))
  expect(withMlb.length / served.length).toBeGreaterThan(0.95)
  const old = ids.filter(id => w.players[id].age >= 33)
  expect(old.reduce((s, id) => s + new Set(linesOf(id).map(l => l.year)).size, 0) / old.length).toBeGreaterThan(8)
  for (const id of ids) expect(w.status[id].minorContract!.entryYear).toBe(w.year - w.status[id].proSeasons)
})

test('비시즌에 시작하면 작년 성적은 막 끝난 시즌이고, 그 겨울에 나이를 한 살 먹는다', async () => {
  const c = await createCareer({ seed: 5, me: { ...hitterInput, nationality: 'DOM' } })
  expect(c).toMatchObject({ year: 2026, phase: 'offseason' })
  expect(Object.keys(c.stats).length).toBeGreaterThan(1000)
  const a = c.pendingYears![2025]
  const ages = Object.keys(a.lines).filter(id => c.players[id]).map(id => c.players[id].age - a.players[id].age)
  expect(new Set(ages)).toEqual(new Set([2])) // 2025년 성적의 나이는 2027 시즌 나이보다 두 살 적다
})
