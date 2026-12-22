import { expect, test } from 'vitest'
import { openDay, resolveItem, runDay } from '../../src/career/agenda'
import { computeAwards } from '../../src/career/awards'
import { ruleDecisions as D } from '../../src/career/decisions'
import { TEAMS } from '../../src/data/teams'
import { newWorld } from './fixtures'

const offseason = (week: number) => {
  const w = newWorld(1)
  computeAwards(w)
  w.phase = 'offseason'; w.offseasonWeek = week
  return w
}
const myLeague = (teamId: string) => (TEAMS.find(t => t.id === teamId)!.league === 'AL' ? '아메리칸리그' : '내셔널리그')

test('비시즌 1·2주 일정에 시상식이 날짜별 항목으로 뜨고 내 리그가 먼저다', async () => {
  for (const [week, titles] of [
    [0, ['시상식 · 골드글러브·실버슬러거']],
    [1, ['시상식 · 신인왕', '시상식 · 올해의 구원투수·사이영상', '시상식 · MVP']],
  ] as const) {
    const w = offseason(week)
    const a = await openDay(w, D)
    const awards = a.items.filter(i => i.kind === 'award')
    expect(awards.map(i => i.title)).toEqual(titles)
    expect(awards[0].groups!.map(g => g.head)[0]).toBe(myLeague(w.me.teamId))
    expect(awards[0].groups).toHaveLength(2)
    expect(a.items.at(-1)!.kind).toBe('week')
  }
  expect((await openDay(offseason(2), D)).items.some(i => i.kind === 'award')).toBe(false)
})

test('내가 받은 상은 시상식 항목에 표시하고 따로 알림을 만들지 않는다', async () => {
  const w = offseason(0)
  for (const r of w.lastAwards!) r.mvp = w.me.playerId
  const a = await openDay(w, D)
  for (const i of a.items.filter(i => i.kind !== 'week')) resolveItem(w, i.id, 'ok')
  await runDay(w, D) // 1주차 시상 소식이 이때 나온다
  expect(w.news.some(n => n.kind === 'mine' && n.text.includes('MVP'))).toBe(true)
  expect(w.agenda?.items.some(i => i.kind === 'notice' && i.text.includes('수상했습니다')) ?? false).toBe(false)
  delete w.agenda; delete w.intl // 대회 명단 발표가 겹치면 시상식 항목이 밀린다
  const mvp = (await openDay(w, D)).items.find(i => i.title === '시상식 · MVP')!
  expect(mvp.text).toContain('내 수상: ')
})
