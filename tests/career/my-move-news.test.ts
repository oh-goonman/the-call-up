import { expect, test } from 'vitest'
import type { CareerEvent } from '../../src/career/events'
import { moveNews } from '../../src/career/news'
import { fastNotices } from '../../src/ui/format'
import { addNews } from '../../src/career/world'
import { newWorld } from './fixtures'

test('콜업·강등 소식은 프런트 말 대신 "이름, 레벨로 승격/강등"', () => {
  const w = newWorld(1), name = w.players[w.me.playerId].name
  w.me.level = 'AAA'
  expect(moveNews(w, 'promotion', 'NYY 산하 AAA로 승격했습니다. 그동안 지켜봤습니다.')).toBe(`${name}, 트리플A로 승격`)
  w.me.level = 'MLB'
  expect(moveNews(w, 'promotion', '스프링캠프 성적으로 개막 로스터에 들었습니다')).toBe(`${name}, 메이저리그로 승격`)
  w.me.level = 'A+'
  expect(moveNews(w, 'demotion', '아무 말')).toBe(`${name}, 하이A로 강등`)
  w.me.level = 'AAA'
  expect(moveNews(w, 'demotion', '아웃라이트로 40인 명단에서 제외됐습니다')).toBe(`${name}, 트리플A로 강등 (아웃라이트)`)
  expect(moveNews(w, 'demotion', '룰5 의무를 채우지 못해 돌아갑니다')).toBe(`${name}, 트리플A로 강등 (룰5 복귀)`)
  expect(moveNews(w, 'trade', '그대로')).toBe('그대로')
})

test('빠르게 넘긴 뒤 알림에 콜업이 두 번 나오지 않는다', () => {
  const w = newWorld(1), before = new Set(w.news)
  addNews(w, '홍길동, 트리플A로 승격', undefined, true)
  const events: CareerEvent[] = [{ kind: 'promotion', text: 'NYY 산하 AAA로 승격했습니다. 대사', news: '홍길동, 트리플A로 승격' }]
  expect(fastNotices(w, before, events).map(e => e.text)).toEqual(['홍길동, 트리플A로 승격'])
})
