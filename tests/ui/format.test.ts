import { formatBatLine, formatDate, formatPitchLine, levelLabel, ratingLabel, standingsRows } from '../../src/ui/format'
import { emptyStat } from '../../src/career/world'
import { TEAMS } from '../../src/data/teams'
import { newWorld } from '../career/fixtures'

const bat = (o: Partial<ReturnType<typeof emptyStat>['bat']>) => ({ ...emptyStat().bat, ...o })
const pit = (o: Partial<ReturnType<typeof emptyStat>['pitch']>) => ({ ...emptyStat().pitch, ...o })

test('타자 한 줄: 4타수 2안타 1홈런 2타점 1볼넷', () => {
  expect(formatBatLine(bat({ ab: 4, h: 2, hr: 1, rbi: 2, bb: 1 }))).toBe('4타수 2안타 1홈런 2타점 1볼넷')
  expect(formatBatLine(bat({ ab: 5, h: 1, k: 2, sb: 1, rbi: 1 }))).toBe('5타수 1안타 1타점 2삼진 1도루')
})
test('0인 항목은 생략하고 타수·안타는 항상 표시', () => {
  expect(formatBatLine(bat({}))).toBe('0타수 0안타')
  expect(formatBatLine(bat({ ab: 3, h: 0 }))).toBe('3타수 0안타')
})
test('투수 한 줄: 6이닝 3피안타 1실점 7삼진, 6 1/3이닝 표기', () => {
  expect(formatPitchLine(pit({ outs: 18, h: 3, r: 1, k: 7 }))).toBe('6이닝 3피안타 1실점 7삼진')
  expect(formatPitchLine(pit({ outs: 19, h: 3, r: 1, k: 7 }))).toBe('6 1/3이닝 3피안타 1실점 7삼진')
  expect(formatPitchLine(pit({ outs: 20, h: 3, r: 1, k: 7, bb: 2, hr: 1 }))).toBe('6 2/3이닝 3피안타 1실점 7삼진 2볼넷 1피홈런')
  expect(formatPitchLine(pit({ outs: 1, h: 0, r: 0, k: 1 }))).toBe('1/3이닝 0피안타 0실점 1삼진')
})
test('formatDate: dayIndex 0 → 3월 27일, 5 → 4월 1일', () => {
  expect(formatDate(0)).toBe('3월 27일'); expect(formatDate(3)).toBe('3월 30일'); expect(formatDate(5)).toBe('4월 1일')
})
test('standingsRows는 승률 내림차순이고 팀 이름이 한국어', () => {
  const w = newWorld(1)
  const al = TEAMS.filter(t => t.league === 'AL')
  al.forEach((t, i) => { w.standings[`${t.id}:MLB`] = { w: 10 + i, l: 20 - i, rs: 0, ra: 0 } })
  const rows = standingsRows(w, 'MLB', 'AL')
  expect(rows).toHaveLength(15)
  expect(rows.map(r => r.w)).toEqual([...rows.map(r => r.w)].sort((a, b) => b - a))
  expect(rows[0].team).toBe(al.at(-1)!.nameKo); expect(rows[0].pct).toBe('.800')
  expect(standingsRows(w, 'A', 'NL')[0].team).toContain('산하 싱글A')
  expect(standingsRows(w, 'A', 'NL')[0].pct).toBe('.000')
  expect(levelLabel('LAD', 'AAA')).toContain('산하'); expect(ratingLabel('contact')).toBe('컨택')
})
