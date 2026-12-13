import { expect, test } from 'vitest'
import { advanceWeek } from '../../src/career/career'
import { ruleDecisions } from '../../src/career/decisions'
import { addNews } from '../../src/career/world'
import { inboxItems, transferItems } from '../../src/ui/format'
import { newWorld } from '../career/fixtures'

test('이적 소식은 이적시장에만 나온다', () => {
  const w = newWorld(1)
  addNews(w, '전환점', undefined, true); addNews(w, '이적 소식', 'transfer')
  expect(transferItems(w).map(n => n.text)).toEqual(['이적 소식'])
  expect(inboxItems(w).map(n => n.text)).toContain('전환점')
  expect(inboxItems(w).map(n => n.text)).not.toContain('이적 소식')
})

test('비시즌 계약 정산 소식에 이적 표시가 붙는다', async () => {
  const t = newWorld(1)
  t.phase = 'offseason'; t.offseasonWeek = 1; t.year = 2028 // 국제전이 없는 해
  await advanceWeek(t, ruleDecisions)
  expect(transferItems(t).some(n => /자유계약|계약 정산/.test(n.text))).toBe(true)
  expect(inboxItems(t).some(n => /자유계약|계약 정산/.test(n.text))).toBe(false)
})
