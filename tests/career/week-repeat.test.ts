import { authorOf } from '../../src/ui/format'
import { stepDay } from '../../src/career/career'
import { ruleDecisions as D } from '../../src/career/decisions'
import { concludeEvent, joinEvent } from '../../src/career/event-day'
import { advanceWeek } from '../../src/career/offseason'
import { newWorld, strongMe } from './fixtures'

test('대표팀 발탁은 그 주 화면이 뜨기 전에 나와서, 다녀와도 지난 주가 다시 나오지 않는다', async () => {
  const w = strongMe(newWorld(1))
  w.phase = 'offseason'; w.offseasonWeek = 0; w.aflDone = w.year
  const events = await advanceWeek(w, D) // 2027년 프리미어12는 1주차 앞에 열린다
  expect(events.some(e => e.text.includes('발탁'))).toBe(true)
  expect(w.offseasonWeek).toBe(1) // 앞 주는 이미 넘어갔다
  joinEvent(w, true); concludeEvent(w)
  await advanceWeek(w, D)
  expect(w.offseasonWeek).toBe(2)
})

test('AFL 명단은 비시즌 첫 주 화면이 뜨기 전에 나온다', async () => {
  const w = newWorld(1)
  for (let i = 0; i < 700 && w.phase !== 'offseason'; i++) await stepDay(w, { kind: 'rest' }, D, { fast: true })
  expect(!!w.afl || w.aflDone === w.year).toBe(true)
}, 300000)

test('대표팀 발탁과 대회 결과는 내 국적 야구 대표팀 계정이 쓴다', async () => {
  const w = strongMe(newWorld(1))
  w.phase = 'offseason'; w.offseasonWeek = 0; w.aflDone = w.year
  await advanceWeek(w, D)
  joinEvent(w, true); concludeEvent(w)
  const mine = w.news.filter(n => /대표팀에 발탁|프리미어12 (우승!|준우승|4강|8강|조별)/.test(n.text))
  expect(mine).toHaveLength(2)
  for (const n of mine) expect(authorOf(w, n)).toMatchObject({ name: '대한민국 야구 대표팀', handle: '@kor_baseball' })
})
