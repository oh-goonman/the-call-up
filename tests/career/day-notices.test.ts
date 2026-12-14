import { expect, test } from 'vitest'
import { fastForward, stepDay } from '../../src/career/career'
import { ruleDecisions } from '../../src/career/decisions'
import type { CareerEvent } from '../../src/career/events'
import { dayNotices } from '../../src/ui/format'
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
}, 120000)
