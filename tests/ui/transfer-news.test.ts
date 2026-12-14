import { expect, test } from 'vitest'
import { advanceWeek } from '../../src/career/career'
import { ruleDecisions } from '../../src/career/decisions'
import { addNews } from '../../src/career/world'
import { inboxItems, marketPosts, transferItems } from '../../src/ui/format'
import { teamDisplayName } from '../../src/data/teams'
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

test('이적시장: 큰 소식은 하나씩, 나머지는 그날 것을 한 게시글로 묶는다', () => {
  const w = newWorld(1)
  const mine = teamDisplayName(w.me.teamId, 'MLB'), other = teamDisplayName(w.me.teamId === 'NYY' ? 'LAD' : 'NYY', 'MLB')
  const add = (text: string, turning?: boolean) => addNews(w, text, 'transfer', turning)
  w.dayIndex = 3
  add(`방출: ${other} — 갑`)
  add(`FA 계약: ${other} — 을 (1년, 연봉 80만 달러)`)
  add(`FA 계약: ${other} — 병 (3년, 연봉 1500만 달러)`)
  add(`방출: ${mine} — 정`)
  add(`${other} ↔ ${other}: 무 ↔ 기`)
  w.dayIndex = 4
  add(`방출: ${other} — 경`)
  add('내 계약', true)
  expect(marketPosts(w).map(p => [p.dayIndex, p.body, p.lines.length])).toEqual([
    [4, '내 계약', 0],
    [4, '그 밖의 이적 소식 1건', 1],
    [3, `${other} ↔ ${other}: 무 ↔ 기`, 0],
    [3, `방출: ${mine} — 정`, 0],
    [3, `FA 계약: ${other} — 병 (3년, 연봉 1500만 달러)`, 0],
    [3, '그 밖의 이적 소식 2건', 2],
  ])
})

test('비시즌에는 날짜가 멈춰 있어 주 단위로 묶는다', () => {
  const w = newWorld(1)
  const other = teamDisplayName(w.me.teamId === 'NYY' ? 'LAD' : 'NYY', 'MLB')
  w.phase = 'offseason'
  for (const week of [1, 2]) { w.offseasonWeek = week; addNews(w, `방출: ${other} — 갑`, 'transfer'); addNews(w, `방출: ${other} — 을`, 'transfer') }
  expect(marketPosts(w).map(p => [p.week, p.lines.length])).toEqual([[2, 2], [1, 2]])
})
