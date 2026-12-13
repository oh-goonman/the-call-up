import { expect, test } from 'vitest'
import { stepDay } from '../../src/career/career'
import { ruleDecisions } from '../../src/career/decisions'
import { itemsFromEvents } from '../../src/career/agenda'
import type { CareerEvent } from '../../src/career/events'
import { inboxItems } from '../../src/ui/format'
import { newWorld } from './fixtures'

test('기사는 마일스톤만 쓰고, 하루 일정이 아니라 소식함에 들어간다', async () => {
  const w = newWorld(1)
  let events: CareerEvent[] = []
  for (let i = 0; i < 60 && !events.some(e => e.from === 'media' && e.kind === 'news'); i++) events = (await stepDay(w, { kind: 'rest' }, ruleDecisions)).events
  const article = events.find(e => e.from === 'media' && e.kind === 'news')!
  expect(article.text).toContain('프로 데뷔')
  w.agenda = { year: w.year, dayIndex: w.dayIndex, stage: 'evening', planned: true, items: [], action: null, call: null, side: null, coached: false, report: null }
  expect(itemsFromEvents(w, [article])).toEqual([])
  expect(inboxItems(w).map(n => n.text)).toContain(article.text)
})
