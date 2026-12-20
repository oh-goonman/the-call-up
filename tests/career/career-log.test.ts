import { expect, test } from 'vitest'
import { bodyCheck, stepDay } from '../../src/career/career'
import { ruleDecisions as D } from '../../src/career/decisions'
import { endOfDay } from '../../src/career/day'
import { bioOf } from '../../src/career/news'
import { requestRole } from '../../src/career/positions'
import { ROUND_KO, playPostseasonDay, seedPostseason } from '../../src/career/postseason'
import { addNews, type World } from '../../src/career/world'
import { injuryRows, careerLog } from '../../src/ui/format'
import { newWorld, pitcherInput } from './fixtures'

const log = (w: World) => careerLog(w).map(n => n.text)

test('약력 문구가 있는 소식만 그 문구로, 오래된 것부터', () => {
  const w = newWorld(1)
  addNews(w, '감독이 말했습니다', 'mine', false, { bio: '' })
  addNews(w, '월드시리즈에서 우승했습니다', undefined, false, { bio: '월드시리즈 우승' })
  expect(log(w)).not.toContain('감독이 말했습니다')
  expect(log(w).at(-1)).toBe('월드시리즈 우승')
  expect(log(w)[0]).toMatch(/입단( \(.+\))?$/) // 입단도 명사형
  expect(w.news.at(-1)!.text).toBe('월드시리즈에서 우승했습니다') // 일정이 쓰는 문장은 그대로
})

test('승격은 레벨마다 처음 한 번만, 강등은 남기지 않는다', () => {
  const w = newWorld(1)
  w.me.level = 'AA'; w.me.peak = 'A'
  expect(bioOf(w, 'promotion', '')).toBe('더블A 첫 승격')
  expect(bioOf(w, 'demotion', '')).toBe('')
  expect(bioOf(w, 'promotion', '')).toBe('')
  w.me.level = 'MLB'
  expect(bioOf(w, 'promotion', '')).toBe('메이저리그 첫 승격')
})

test('보직 요청 결과는 소식함에 남기지 않는다', () => {
  const w = newWorld(1, pitcherInput)
  w.phase = 'offseason'; w.me.goal = 'starter'
  expect(requestRole(w, 'reliever').ok).toBe(true)
  expect(log(w).some(t => t.includes('보직'))).toBe(false)
})

test('기사는 데뷔만 약력에 남는다', () => {
  const w = newWorld(1)
  for (const bio of ['프로 데뷔', '프로 첫 안타', '시즌 100안타', '메이저리그 데뷔']) addNews(w, bio, 'media', false, { bio })
  expect(log(w).slice(1)).toEqual(['프로 데뷔', '메이저리그 데뷔'])
})

test('부상은 소식함 대신 부상 이력에 실제 결장 일수와 함께 남는다', async () => {
  const w = newWorld(1), id = w.me.playerId
  const spec = { name: '발목 염좌', severity: 'minor' as const, minDays: 60, maxDays: 90 }
  const check = (had: boolean) => bodyCheck(w, D, had, () => {}, [])
  w.status[id].injury = { name: spec.name, daysLeft: 70, spec }
  await check(false)
  w.status[id].injury!.daysLeft = 3
  expect(injuryRows(w).map(r => r.slice(1))).toEqual([['발목 염좌', '회복 중', '－']])
  for (let i = 0; i < 3; i++) endOfDay(w, new Set(), [id])
  await check(true)
  expect(injuryRows(w).map(r => r.slice(1))).toEqual([['발목 염좌', '3일', '－']])
  expect(log(w).some(t => /부상|염좌|결장/.test(t))).toBe(false)
})

test('포스트시즌 라운드가 끝나면 MLB 탭에 결과 글이 오른다', () => {
  const w = newWorld(1)
  w.phase = 'postseason'; w.dayIndex = w.schedule.length
  w.postseason = seedPostseason(w)
  for (let i = 0; i < 20 && w.postseason.round === 'WC'; i++) playPostseasonDay(w)
  const post = w.news.filter(n => n.kind === 'office').at(-1)!
  expect(post.title).toBe(`${w.year}시즌 ${ROUND_KO.WC} 결과`)
  expect(post.lines).toHaveLength(4)
  expect(post.lines![0]).toMatch(/ 2 - [01] /)
})

test('내 팀의 탈락·우승은 일정 항목이 되고, 우승만 약력에 남는다', async () => {
  const run = async (champion: boolean) => {
    const w = newWorld(1), mine = w.me.teamId
    w.me.level = 'MLB'; w.phase = 'postseason'; w.dayIndex = w.schedule.length
    const ps = w.postseason = seedPostseason(w)
    // 내 팀이 1승만 더하거나 더 지면 끝나는 월드시리즈
    ps.round = 'WS'
    ps.series = [{ round: 'WS', league: 'MLB', high: mine, low: mine === 'SF' ? 'LAD' : 'SF', wins: champion ? { high: 3, low: 0 } : { high: 0, low: 3 }, need: 4, games: 3, winner: null }]
    for (let i = 0; i < 40 && (ps.round as string) !== 'done'; i++) {
      const s = ps.series[0]
      s.wins = champion ? { high: 3, low: 0 } : { high: 0, low: 3 }
      const { events } = await stepDay(w, { kind: 'rest' }, D, { fast: true })
      const mineNews = events.filter(e => e.title === '포스트시즌')
      if (mineNews.length) return { w, text: mineNews[0].text, from: mineNews[0].from, won: s.winner === mine }
    }
    throw new Error('월드시리즈가 끝나지 않았습니다')
  }
  const results = [await run(true), await run(false)]
  for (const r of results) {
    expect(r.from).toBe('manager')
    expect(r.text).toBe(r.won ? '팀이 월드시리즈에서 우승했습니다' : '팀이 월드시리즈에서 탈락했습니다')
    expect(log(r.w).includes('월드시리즈 우승')).toBe(r.won)
    expect(log(r.w).some(t => t.includes('탈락'))).toBe(false)
  }
})
