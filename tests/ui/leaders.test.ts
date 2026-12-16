import { leaderBoards } from '../../src/ui/leaders'
import { emptyStat, type World } from '../../src/career/world'
import { TEAMS } from '../../src/data/teams'
import { newWorld } from '../career/fixtures'

/** 모든 팀이 100경기를 치렀고, 내 레벨·리그의 타자들이 차례로 i안타 i홈런을 친 세계 */
function setup() {
  const w: World = newWorld(1)
  const lv = w.me.level, lg = TEAMS.find(t => t.id === w.me.teamId)!.league
  for (const k of Object.keys(w.standings)) w.standings[k as keyof typeof w.standings] = { w: 60, l: 40, rs: 0, ra: 0 }
  const hitters = TEAMS.filter(t => t.league === lg).flatMap(t => w.clubs[`${t.id}:${lv}`]).filter(id => w.players[id].position !== 'P' && id !== w.me.playerId)
  hitters.forEach((id, i) => { const s = emptyStat(); s.bat.ab = s.bat.pa = 400; s.bat.h = 50 + i; s.bat.hr = i; w.stats[id] = s })
  return { w, lv, lg, hitters }
}
const mine = (w: World, ab: number, h: number, hr: number) => {
  const s = emptyStat(); s.bat.ab = s.bat.pa = ab; s.bat.h = h; s.bat.hr = hr
  w.stats[w.me.playerId] = s
  w.me.splits = [{ year: w.year, teamId: w.me.teamId, level: w.me.level, stat: s }]
}

test('5위까지만 표에 두고 내 선수가 밖이면 순위를 작게 적는다', () => {
  const { w, lv, lg, hitters } = setup()
  mine(w, 400, 1, 1)
  const hr = leaderBoards(w, lv, lg, false).find(b => b.title === '홈런')!
  expect(hr.rows.map(r => r.id)).toEqual(hitters.slice(-5).reverse())
  expect(hr.rows[0].rank).toBe(1)
  expect(hr.note).toMatch(/^내 순위: ([6-9]|[1-9][0-9]+)위 \(1\)$/)
})
test('타율은 규정타석을 채운 선수만, 내 선수가 모자라면 규정 미달', () => {
  const { w, lv, lg, hitters } = setup()
  mine(w, 100, 90, 0)
  const avg = leaderBoards(w, lv, lg, false).find(b => b.title === '타율')!
  expect(avg.rows).toHaveLength(5)
  expect(avg.rows.some(r => r.me)).toBe(false)
  expect(avg.note).toBe('내 선수: 규정 미달 (.900)')
  expect(avg.rows[0].id).toBe(hitters.at(-1))
})
test('투수 순위는 평균자책이 낮은 순이고 항목은 5개', () => {
  const { w, lv, lg } = setup()
  const pitchers = TEAMS.filter(t => t.league === lg).flatMap(t => w.clubs[`${t.id}:${lv}`]).filter(id => w.players[id].position === 'P')
  pitchers.forEach((id, i) => { const s = emptyStat(); s.pitch.outs = 600; s.pitch.r = i; w.stats[id] = s })
  const boards = leaderBoards(w, lv, lg, true)
  expect(boards.map(b => b.title)).toEqual(['평균자책점', '승', '탈삼진', '세이브', '홀드'])
  expect(boards[0].rows[0]).toMatchObject({ id: pitchers[0], value: '0.00' })
  expect(boards[1].rows).toHaveLength(0) // 0승은 순위에 올리지 않는다
})
