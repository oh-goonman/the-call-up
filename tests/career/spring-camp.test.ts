import { OFFSEASON } from '../../src/career/rules'
import { campRoster, openCamp, playCampDay } from '../../src/career/spring'
import { finishCampWeek } from '../../src/career/spring'
import type { World } from '../../src/career/world'
import { newWorld } from './fixtures'

/** 40인에 들어 메이저 캠프에서 시범경기를 시작하는 선수 */
function inCamp(seed = 1): World {
  const w = newWorld(seed)
  w.phase = 'offseason'; w.offseasonWeek = OFFSEASON.camp; w.aflDone = w.year
  w.forty[w.me.teamId].push(w.me.playerId)
  openCamp(w)
  return w
}
const play = (w: World, days: number) => { for (let i = 0; i < days; i++) { playCampDay(w); if ((w.me.campDay ?? 0) >= OFFSEASON.springGames) { w.me.campDay = 0; w.offseasonWeek++ } } }
const isP = (w: World, id: string) => w.players[id].position === 'P'

test('시범경기 첫날 캠프 명단은 40인과 초청선수이고, 전원의 올봄 성적을 쌓는다', () => {
  const w = inCamp()
  expect(w.me.camp!.list).toEqual(campRoster(w))
  play(w, 5)
  const played = Object.keys(w.me.camp!.stats)
  expect(played.length).toBeGreaterThan(30)
  expect(played.every(id => w.me.camp!.list.includes(id))).toBe(true)
})
test('불펜 투수와 야수는 적게 나온 순으로 고르게 기회를 받는다', () => {
  const w = inCamp()
  play(w, 5) // 말소가 시작되기 전 첫 주
  const apps = w.me.camp!.apps
  for (const pitcher of [true, false]) {
    const n = w.me.camp!.list.filter(id => isP(w, id) === pitcher && !w.status[id].injury).map(id => apps[id] ?? 0)
    expect(Math.min(...n)).toBeGreaterThanOrEqual(1)
  }
})
test('시범경기 첫 2주의 선발은 2~3이닝만 던진다', () => {
  const w = inCamp()
  play(w, 5)
  const starts = Object.entries(w.me.camp!.stats).filter(([, s]) => s.gs > 0)
  expect(starts.length).toBeGreaterThan(0)
  for (const [, s] of starts) expect(s.pitch.outs / s.g).toBeLessThanOrEqual(9)
})

test('캠프에서 다쳐 알린 주에는 낫지 않고, 다음 캠프 주부터 7일씩 낫는다', async () => {
  const w = newWorld(1); w.phase = 'offseason'; w.offseasonWeek = OFFSEASON.camp
  const st = w.status[w.me.playerId]
  st.injury = { name: '손가락 물집', daysLeft: 6, spec: { name: '손가락 물집', minDays: 6, maxDays: 6 } as never, camp: true }
  st.injury.fresh = true // 일정에서 부상을 알리면 runDay가 붙인다
  w.me.campDay = OFFSEASON.springGames
  finishCampWeek(w)
  expect(st.injury!.daysLeft).toBe(6); expect(st.injury!.fresh).toBeUndefined()
  w.me.campDay = OFFSEASON.springGames
  finishCampWeek(w)
  expect(st.injury).toBeNull()
})
