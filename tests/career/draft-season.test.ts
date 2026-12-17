import { stepDay } from '../../src/career/career'
import { ruleDecisions } from '../../src/career/decisions'
import { nextDraftOrder } from '../../src/career/draft'
import { seedPostseason } from '../../src/career/postseason'
import { rosterProblems } from '../../src/career/roster'
import { clubKey, type World } from '../../src/career/world'
import { TEAMS, teamDisplayName } from '../../src/data/teams'
import { fromJson, toJson } from '../../src/save'
import { overall } from '../../src/career/overall'
import { newWorld, nextWeek } from './fixtures'

const step = (w: World) => stepDay(w, { kind: 'rest' }, ruleDecisions, { fast: true })
const beforeDraft = (): World => {
  const w = newWorld()
  w.dayIndex = w.schedule.findIndex(d => d.kind === 'allstar') - 1
  return w
}
const load = (w: World): World => {
  const r = fromJson(toJson(w))
  if (!r.ok) throw new Error(r.reason)
  return r.world
}
const added = (before: string[], w: World) => Object.values(w.players).filter(p => !before.includes(p.id))
const draftNews = (w: World) => w.news.filter(n => n.text.includes('드래프트'))

test('올스타 전날 드래프트가 열리고 소식이 남으며 그날과 다음 날이 진행된다', async () => {
  const w = beforeDraft(), before = Object.keys(w.players), day = w.dayIndex
  const r = await step(w)
  expect(added(before, w)).toHaveLength(600)
  expect(r.report).not.toBeNull()
  const texts = r.events.filter(e => e.kind === 'news' && e.text.includes('드래프트')).map(e => e.text)
  expect(texts).toHaveLength(2)
  expect(texts[0]).toContain(`전체 1순위: ${teamDisplayName(w.draftOrder[0], 'MLB')}`)
  expect(texts[1]).toContain(`${teamDisplayName(w.me.teamId, 'MLB')} 1라운드`)
  await step(w)
  expect(w.dayIndex).toBe(day + 2)
  expect(draftNews(w)).toHaveLength(2)
  expect(rosterProblems(w)).toEqual([])
})

test('드래프트 전날 저장→불러오기 후 진행하면 같은 선수들이 들어온다', async () => {
  const w = beforeDraft(), before = Object.keys(w.players), loaded = load(w)
  await step(w); await step(loaded)
  expect(added(before, loaded)).toEqual(added(before, w))
})

test('드래프트 날 저장→불러오기 후 다음 날에는 다시 열리지 않는다', async () => {
  const w = beforeDraft()
  await step(w)
  const loaded = load(w), before = Object.keys(loaded.players)
  await step(loaded)
  expect(added(before, loaded)).toEqual([])
  expect(draftNews(loaded)).toHaveLength(2)
})

test('시즌 종료 뒤 draftOrder: 탈락 팀 추첨 뒤 플레이오프 팀이 뒤로, 최저 승률 팀은 상위 6픽 안', async () => {
  const w = newWorld()
  TEAMS.forEach((t, i) => { w.standings[clubKey(t.id, 'MLB')] = { w: 60 + i, l: 102 - i, rs: 0, ra: 0 } })
  const worst = TEAMS[7].id
  w.standings[clubKey(worst, 'MLB')] = { w: 1, l: 161, rs: 0, ra: 0 }
  w.standings[clubKey(TEAMS[0].id, 'MLB')] = { ...w.standings[clubKey(TEAMS[1].id, 'MLB')] }
  w.phase = 'postseason'
  w.postseason = { ...seedPostseason(w), round: 'done' }
  const order = nextDraftOrder(w), playoff = [...w.postseason.seeds.AL, ...w.postseason.seeds.NL]
  expect(new Set(order).size).toBe(TEAMS.length)
  expect(order.slice(-playoff.length).sort()).toEqual([...playoff].sort())
  expect(order.slice(0, 6)).toContain(worst === order[0] || !playoff.includes(worst) ? worst : order[0])
  expect(nextDraftOrder(w)).toEqual(order)
  await step(w)
  expect(w.phase).toBe('offseason')
  expect(w.draftOrder).toEqual(order)
})

test('비시즌 4주차에 국제 계약, rosterProblems []', async () => {
  const w = newWorld(), before = Object.keys(w.players)
  w.phase = 'offseason'; w.offseasonWeek = 10
  const events = await nextWeek(w, ruleDecisions)
  expect(added(before, w).filter(p => p.nationality !== 'USA' && p.age <= 18).length).toBeGreaterThanOrEqual(150)
  expect(events.map(e => e.text)).toContain(`국제 계약: ${teamDisplayName(w.me.teamId, 'MLB')}가 신인 5명과 계약했습니다`)
  expect(rosterProblems(w)).toEqual([])
})

const avgOverall = (w: World, level: 'MLB' | 'ROK') => {
  const ids = TEAMS.flatMap(t => w.clubs[clubKey(t.id, level)])
  return ids.reduce((s, id) => s + overall(w.players[id]), 0) / ids.length
}
const shape = (w: World) => ({ players: Object.keys(w.players).length, mlb: avgOverall(w, 'MLB'), rok: avgOverall(w, 'ROK') })

test('5시즌+비시즌을 선택 없이 돌려도 명단 규칙·선수 수·평균 실력이 유지된다', async () => {
  const w = newWorld(), start = shape(w), years = [start]
  for (let year = 1; year <= 5; year++) {
    for (let d = 0; w.phase !== 'offseason' && d < 700; d++) await step(w)
    expect(w.phase).toBe('offseason')
    for (let i = 0; i < 20 && w.phase === 'offseason'; i++) await nextWeek(w, ruleDecisions)
    expect(w.phase).toBe('season')
    expect(rosterProblems(w)).toEqual([])
    years.push(shape(w))
  }
  console.log(years.map((y, i) => `${i}: ${y.players}명 MLB ${y.mlb.toFixed(2)} ROK ${y.rok.toFixed(2)}`).join('\n'))
  for (const y of years) {
    expect(Math.abs(y.players - start.players)).toBeLessThanOrEqual(start.players * 0.1)
    expect(Math.abs(y.mlb - start.mlb)).toBeLessThanOrEqual(4)
    expect(Math.abs(y.rok - start.rok)).toBeLessThanOrEqual(6)
  }
}, 600_000)
