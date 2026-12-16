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

test('선택 결과는 받아들인 것만 약력에 남는다', () => {
  const w = newWorld(1)
  w.me.choice = { kind: 'minorOptout' }
  respondChoice(w, false)
  w.me.choice = { kind: 'qo' }
  respondChoice(w, false)
  expect(mineItems(w).map(n => n.text).some(t => /유지|거절/.test(t))).toBe(false)
  w.me.choice = { kind: 'qo' }
  respondChoice(w, true)
  expect(mineItems(w)[0].text).toBe('퀄리파잉 오퍼 수락')
})
