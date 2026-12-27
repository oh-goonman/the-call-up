import { computeAwards, type AwardResult } from '../../../src/career/awards'
import { awardPpi, markPpi } from '../../../src/career/ppi'
import { PPI_MAX_AGE, ROOKIE_MAX_DAYS, SERVICE_DAYS_PER_YEAR } from '../../../src/career/rules'
import { clubKey, statOf, type World } from '../../../src/career/world'
import { TEAMS } from '../../../src/data/teams'
import { newWorld } from '../../support/career'

const marked = (w: World) => Object.keys(w.status).filter(id => w.status[id].ppi)
const result = (over: Partial<AwardResult>): AwardResult =>
  ({ year: 2027, league: 'AL', mvp: '', cyYoung: '', roy: '', reliever: '', goldGlove: {}, silverSlugger: {}, ...over })

test('새 월드의 ppi 선수는 모두 조건을 만족한다', () => {
  const w = newWorld(1)
  const ids = marked(w)
  expect(ids.length).toBeGreaterThan(0)
  for (const id of ids) {
    const st = w.status[id]
    expect(w.clubs[clubKey(st.ppi!, 'MLB')]).toContain(id)
    expect(st.mlbSeasons).toBe(0)
    expect(st.mlbDays).toBeLessThanOrEqual(ROOKIE_MAX_DAYS)
    expect(w.players[id].age).toBeLessThanOrEqual(PPI_MAX_AGE)
  }
})
test('markPpi는 이전 표시를 지우고 다시 붙인다', () => {
  const w = newWorld(1)
  const [id] = marked(w)
  w.status[id].mlbAb = 131
  markPpi(w)
  expect(w.status[id].ppi).toBeUndefined()
})
test('수상하면 그 팀에 지명권 1장, 두 상을 받아도 1장', () => {
  const w = newWorld(1)
  const [id] = marked(w), team = w.status[id].ppi!
  expect(awardPpi(w, [result({ roy: id, mvp: id })])).toEqual([team])
  expect(w.extraPicks).toEqual([{ teamId: team, kind: 'ppi' }])
  expect(awardPpi(w, [result({ cyYoung: id })])).toEqual([])
})
test('팀을 옮긴 선수는 지명권이 없다', () => {
  const w = newWorld(1)
  const [id] = marked(w), team = w.status[id].ppi!
  const other = TEAMS.find(t => t.id !== team)!.id
  w.clubs[clubKey(team, 'MLB')] = w.clubs[clubKey(team, 'MLB')].filter(x => x !== id)
  w.clubs[clubKey(other, 'MLB')].push(id)
  expect(awardPpi(w, [result({ roy: id })])).toEqual([])
  expect(w.extraPicks).toEqual([])
})
test('mlbSeasons가 0이어도 서비스 일수가 많으면 신인왕이 아니다', () => {
  const w = newWorld(1)
  const id = w.clubs[clubKey(TEAMS.find(t => t.league === 'AL')!.id, 'MLB')].find(x => w.players[x].position !== 'P')!
  const s = statOf(w, id); s.g = 150; s.bat = { ...s.bat, pa: 650, ab: 580, h: 250, hr: 60, bb: 70 }
  w.status[id].mlbDays = SERVICE_DAYS_PER_YEAR + ROOKIE_MAX_DAYS + 1; w.status[id].seasonMlbDays = SERVICE_DAYS_PER_YEAR
  expect(computeAwards(w).find(a => a.league === 'AL')!.roy).not.toBe(id)
  w.status[id].mlbDays--
  expect(computeAwards(w).find(a => a.league === 'AL')!.roy).toBe(id)
})
