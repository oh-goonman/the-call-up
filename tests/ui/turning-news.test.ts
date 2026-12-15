import { expect, test } from 'vitest'
import { respondChoice } from '../../src/career/choices'
import { addNews } from '../../src/career/world'
import { mineItems, transferItems } from '../../src/ui/format'
import { newWorld } from '../career/fixtures'

test('소식함에는 커리어의 전환점만, 최신이 위', () => {
  const w = newWorld(1)
  expect(mineItems(w).map(n => n.text)).toEqual([expect.stringContaining('입단')])
  addNews(w, '코치 조언')
  addNews(w, '남의 이적', 'transfer')
  addNews(w, '내 계약', 'transfer', true)
  expect(mineItems(w).map(n => n.text)).toEqual(['내 계약', expect.stringContaining('입단')])
  expect(transferItems(w).map(n => n.text)).toEqual(['내 계약', '남의 이적'])
})

test('선택 결과는 내 선수 소식에 남는다', () => {
  const w = newWorld(1)
  w.me.choice = { kind: 'minorOptout' }
  respondChoice(w, false)
  expect(mineItems(w).some(n => n.text === '마이너 계약을 유지합니다')).toBe(true)
  w.me.choice = { kind: 'qo' }
  respondChoice(w, false)
  expect(mineItems(w)[0].text).toBe('퀄리파잉 오퍼를 거절했습니다')
})
