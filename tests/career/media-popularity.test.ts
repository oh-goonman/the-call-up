import { expect, test } from 'vitest'
import { stepDay } from '../../src/career/career'
import { ruleDecisions } from '../../src/career/decisions'
import { itemsFromEvents } from '../../src/career/agenda'
import type { CareerEvent } from '../../src/career/events'
import { inboxItems } from '../../src/ui/format'
import { newWorld } from './fixtures'

test('기사 뒤에 인기도 변화를 붙인다', async () => {
  const w = newWorld(1)
  const d = { ...ruleDecisions, media: async () => ({ line: '기사 한 줄', popularityDelta: 3 }) }
  let text = ''
  for (let i = 0; i < 60 && !text; i++) text = (await stepDay(w, { kind: 'rest' }, d)).events.find(e => e.from === 'media')?.text ?? ''
  expect(text).toBe('기사 한 줄 (인기도 +3)')
})

test('기사는 하루 일정이 아니라 소식함에 들어간다', async () => {
  const w = newWorld(1)
  const d = { ...ruleDecisions, media: async () => ({ line: '기사 한 줄', popularityDelta: 3 }) }
  let events: CareerEvent[] = []
  for (let i = 0; i < 60 && !events.some(e => e.from === 'media'); i++) events = (await stepDay(w, { kind: 'rest' }, d)).events
  w.agenda = { year: w.year, dayIndex: w.dayIndex, stage: 'evening', planned: true, items: [], action: null, call: null, side: null, coached: false, report: null }
  expect(itemsFromEvents(w, events.filter(e => e.from === 'media' && e.kind === 'news'))).toEqual([])
  expect(inboxItems(w).map(n => n.text)).toContain('기사 한 줄 (인기도 +3)')
})
