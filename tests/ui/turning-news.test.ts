import { expect, test } from 'vitest'
import { respondChoice } from '../../src/career/choices'
import { addNews } from '../../src/career/world'
import { inboxItems, transferItems } from '../../src/ui/format'
import { newWorld } from '../career/fixtures'

test('소식함에는 커리어의 전환점만, 최신이 위', () => {
  const w = newWorld(1)
  expect(inboxItems(w).map(n => n.text)).toEqual([expect.stringContaining('입단')])
  addNews(w, '코치 조언')
  addNews(w, '남의 이적', 'transfer')
  addNews(w, '내 계약', 'transfer', true)
  w.me.managerLog = [{ year: w.year, dayIndex: 0, text: '감독: 대사' }]
  expect(inboxItems(w).map(n => n.text)).toEqual(['내 계약', expect.stringContaining('입단')])
  expect(transferItems(w).map(n => n.text)).toEqual(['내 계약', '남의 이적'])
})

test('계약을 바꾸는 선택만 전환점', () => {
  const w = newWorld(1)
  w.me.choice = { kind: 'minorOptout' }
  respondChoice(w, false)
  expect(inboxItems(w).some(n => n.text === '마이너 계약을 유지합니다')).toBe(false)
  w.me.choice = { kind: 'qo' }
  respondChoice(w, false)
  expect(inboxItems(w)[0].text).toBe('퀄리파잉 오퍼를 거절했습니다')
})
