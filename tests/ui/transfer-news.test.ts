import { expect, test } from 'vitest'
import { advanceWeek } from '../../src/career/career'
import { ruleDecisions } from '../../src/career/decisions'
import { addNews } from '../../src/career/world'
import { careerLog, marketPosts, newsWhen, transferItems } from '../../src/ui/format'
import { teamDisplayName } from '../../src/data/teams'
import { newWorld } from '../career/fixtures'

test('이적 소식은 이적시장에만 나온다', () => {
  const w = newWorld(1)
  addNews(w, '전환점', undefined, true, { bio: '전환점' }); addNews(w, '이적 소식', 'transfer')
  expect(transferItems(w).map(n => n.text)).toEqual(['이적 소식'])
  expect(careerLog(w).map(n => n.text)).toContain('전환점')
  expect(careerLog(w).map(n => n.text)).not.toContain('이적 소식')
})

test('비시즌 계약 정산 소식에 이적 표시가 붙는다', async () => {
  const t = newWorld(1)
  t.phase = 'offseason'; t.offseasonWeek = 1; t.year = 2028 // 국제전이 없는 해
  await advanceWeek(t, ruleDecisions)
  expect(transferItems(t).some(n => /자유계약|계약 정산/.test(n.text))).toBe(true)
  expect(careerLog(t).some(n => /자유계약|계약 정산/.test(n.text))).toBe(false)
})

test('이적시장: 큰 소식은 제목 없는 한 줄, 작은 소식은 같은 날끼리 제목 있는 한 글로 묶는다', () => {
  const w = newWorld(1)
  const mine = teamDisplayName(w.me.teamId, 'MLB'), other = teamDisplayName(w.me.teamId === 'NYY' ? 'LAD' : 'NYY', 'MLB')
  const add = (text: string, tag: string, turning?: boolean) => addNews(w, text, 'transfer', turning, { tag })
  w.dayIndex = 3
  add(`방출: ${other} — 갑`, '방출')
  add(`방출: ${other} — 갑2`, '방출')
  add(`FA 계약: ${other} — 을 (1년 총 80만 달러, 연평균 80만 달러)`, 'FA 계약')
  add(`FA 계약: ${other} — 을2 (1년 총 80만 달러, 연평균 80만 달러)`, 'FA 계약')
  add(`FA 계약: ${other} — 병 (3년 총 4500만 달러, 연평균 1500만 달러)`, 'FA 계약')
  add(`방출: ${mine} — 정`, '방출')
  add(`${other} ↔ ${other}: 무 ↔ 기`, '트레이드')
  w.dayIndex = 4
  add(`방출: ${other} — 경`, '방출')
  add('내 계약', '재계약', true)
  expect(marketPosts(w).map(p => [p.dayIndex, p.title ?? p.text, p.lines?.length ?? 0])).toEqual([
    [4, '내 계약', 0],
    [4, `방출: ${other} — 경`, 0],            // 같은 날·같은 유형이 하나뿐이면 한 줄 그대로
    [3, `${other} ↔ ${other}: 무 ↔ 기`, 0],
    [3, `방출: ${mine} — 정`, 0],              // 내 팀 소식은 큰 소식
    [3, `FA 계약: ${other} — 병 (3년 총 4500만 달러, 연평균 1500만 달러)`, 0],
    [3, `${newsWhen({ year: w.year, dayIndex: 3 })}자 이적 소식`, 4], // 작은 이적은 유형이 달라도 같은 날이면 한 글
  ])
})

test('비시즌에는 날짜가 멈춰 있어 주 단위로 묶는다', () => {
  const w = newWorld(1)
  const other = teamDisplayName(w.me.teamId === 'NYY' ? 'LAD' : 'NYY', 'MLB')
  w.phase = 'offseason'
  for (const week of [1, 2]) { w.offseasonWeek = week; addNews(w, `방출: ${other} — 갑`, 'transfer', false, { tag: '방출' }); addNews(w, `방출: ${other} — 을`, 'transfer', false, { tag: '방출' }) }
  expect(marketPosts(w).map(p => [p.week, p.lines!.length])).toEqual([[2, 2], [1, 2]])
})

test('묶음 안의 줄에는 유형을 남긴다(글이 이미 유형으로 시작하면 그대로)', () => {
  const w = newWorld(1)
  addNews(w, '방출: 구단 — 갑', 'transfer', false, { tag: '방출' }); addNews(w, '을 선수가 팀을 옮깁니다', 'transfer', false, { tag: '웨이버' })
  expect(marketPosts(w)[0].lines).toEqual(['[웨이버] 을 선수가 팀을 옮깁니다', '방출: 구단 — 갑'])
})
