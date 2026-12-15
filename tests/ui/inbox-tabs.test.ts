import { expect, test } from 'vitest'
import { addNews } from '../../src/career/world'
import { allItems, mineItems, officeItems, transferItems } from '../../src/ui/format'
import { newWorld } from '../career/fixtures'

test('소식함 탭: 내 선수·이적시장·사무국으로 나뉘고 일반 소식은 어디에도 없다', () => {
  const w = newWorld(1)
  w.news = []
  addNews(w, '전환점', undefined, true); addNews(w, '큰 부상 아님', 'mine'); addNews(w, '기사', 'media')
  addNews(w, '이적 A', 'transfer'); addNews(w, 'AL ↔ NL 트레이드: 가 ↔ 나', 'transfer')
  addNews(w, '사무국 통보', 'office'); addNews(w, '호수비를 펼쳤습니다')
  expect(mineItems(w).map(n => n.text)).toEqual(['기사', '큰 부상 아님', '전환점'])
  expect(officeItems(w).map(n => n.text)).toEqual(['사무국 통보'])
  expect(transferItems(w).map(n => n.text)).toEqual(['AL ↔ NL 트레이드: 가 ↔ 나', '이적 A'])
  // 전체: 내 선수 + 사무국 + 큰 이적 소식만(작은 이적은 이적시장 탭에만)
  expect(allItems(w).map(n => n.text)).toEqual(['사무국 통보', 'AL ↔ NL 트레이드: 가 ↔ 나', '기사', '큰 부상 아님', '전환점'])
})
