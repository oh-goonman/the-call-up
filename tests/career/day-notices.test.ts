import { expect, test } from 'vitest'
import { fastForward, stepDay } from '../../src/career/career'
import { ruleDecisions } from '../../src/career/decisions'
import type { CareerEvent } from '../../src/career/events'
import { addNews } from '../../src/career/world'
import { dayNotices, fastNotices } from '../../src/ui/format'
import { newWorld, nextWeek } from './fixtures'

test('하루 알림에는 리그·구단의 일이 빠지고 내 일만 남는다', async () => {
  const w = newWorld(4), events: CareerEvent[] = []
  for (let i = 0; i < 250 && w.phase === 'season'; i++) events.push(...(await stepDay(w, { kind: 'rest' }, ruleDecisions, { fast: true })).events)
  for (let i = 0; i < 20 && w.phase !== 'offseason'; i++) events.push(...(await fastForward(w, 'seasonEnd', ruleDecisions)).events)
  for (let i = 0; i < 25 && w.phase === 'offseason' && !w.me.retired; i++) {
    events.push(...await nextWeek(w, ruleDecisions))
    w.me.pendingConsent = null; w.me.pendingOffer = null; w.me.choice = null
  }
  expect(w.phase).toBe('season')
  const shown = dayNotices(events).map(e => e.text)
  const others = /^드래프트 |^계약 정산|^마이너 FA:|^국제 계약|시상식이 끝났습니다|^사치세|^룰5 지명 (영입|이탈)/
  expect(events.filter(e => others.test(e.text)).length).toBeGreaterThanOrEqual(4)
  expect(shown.filter(t => others.test(t))).toEqual([])
  expect(shown).toContain('정규시즌이 끝났습니다')
}, 300_000)   // 시즌을 돈다: 느린 묶음(npm run test:slow)

test('빠르게 넘긴 뒤 알림에는 그동안의 큰 일만 남고 면담 대답과 리그 이적은 빠진다', () => {
  const w = newWorld(1)
  addNews(w, '전부터 있던 큰 일', undefined, true)
  const before = new Set(w.news)
  addNews(w, '감독 성적: 더 노력하겠습니다')
  addNews(w, 'A ↔ B 트레이드', 'transfer')
  addNews(w, '트리플A로 승격했습니다', undefined, true)
  const events: CareerEvent[] = [{ kind: 'allstar', text: '올스타에 선정됐습니다' }, { kind: 'news', text: '트리플A로 승격했습니다' }]
  expect(fastNotices(w, before, events).map(e => e.text)).toEqual(['트리플A로 승격했습니다', '올스타에 선정됐습니다'])
})
