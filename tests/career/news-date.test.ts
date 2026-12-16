import { expect, test } from 'vitest'
import { stepDay } from '../../src/career/career'
import { ruleDecisions } from '../../src/career/decisions'
import { dateOfDay } from '../../src/career/schedule'
import { clubKey } from '../../src/career/world'
import { newWorld } from './fixtures'

test('경기 뒤에 쓰는 소식(부상자 명단 등)도 그날 날짜다', async () => {
  const w = newWorld(1)
  const hurt = w.clubs[clubKey('NYY', 'MLB')][0]
  w.status[hurt].injury = { name: '테스트 부상', daysLeft: 30, spec: { name: '테스트 부상', minDays: 30, maxDays: 30 } as never }
  const today = w.dayIndex, before = new Set(w.news)
  await stepDay(w, { kind: 'rest' }, ruleDecisions, { fast: true })
  const added = w.news.filter(n => !before.has(n))
  const il = added.find(n => n.title?.includes('부상자 명단'))!
  const d = dateOfDay(today)
  expect(il.title).toContain(`${d.month}월 ${d.dom}일`)
  expect([...new Set(added.map(n => n.dayIndex))]).toEqual([today])
})
