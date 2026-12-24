import { crownChampion, seasonLean } from '../../src/career/lean-season'
import { leaningsOf } from '../../src/career/leanings'
import { TEAMS } from '../../src/data/teams'
import { clubKey, type World } from '../../src/career/world'
import { newWorld } from './fixtures'

const hitters = (w: World): string[] => TEAMS.flatMap(t => w.clubs[clubKey(t.id, 'MLB')]).filter(id => w.players[id].position !== 'P' && id !== w.me.playerId)
function season(w: World): void { for (const t of TEAMS) Object.assign(w.standings[clubKey(t.id, 'MLB')], { w: 50, l: 50 }) }
const gsLine = (gs: number) => ({ g: gs, gs, bat: {}, pitch: {}, field: 0 }) as never

test('시즌 사건: 주전이던 야수가 올해 거의 못 뛰면 주전 탈락(균형형→출전형 50%), 기록은 trk에 줄여 담는다', () => {
  const w = newWorld(1); season(w)
  const ids = hitters(w)
  for (const id of ids) { w.status[id].lean = { rival: 'mixed' }; w.status[id].trk = { s: 1 }; w.stats[id] = gsLine(5) }
  seasonLean(w)
  const moved = ids.filter(id => leaningsOf(w, id).rival === 'playing').length / ids.length
  expect(Math.abs(moved - 0.5)).toBeLessThan(0.1)
  expect(ids.every(id => !w.status[id].trk?.s)).toBe(true)   // 올해는 주전이 아니다
  expect(w.status[w.me.playerId].trk).toBeUndefined()
})
test('시즌 사건: 주전으로 뛰면 trk.s가 켜지고 못 뛰던 해가 이어지면 벤치 횟수가 쌓인다', () => {
  const w = newWorld(1); season(w)
  const ids = hitters(w)
  for (const id of ids) w.stats[id] = gsLine(80)
  seasonLean(w)
  expect(ids.every(id => w.status[id].trk?.s === 1)).toBe(true)
  for (const id of ids) w.stats[id] = gsLine(0)
  seasonLean(w)
  seasonLean(w)
  const benched = ids.filter(id => (w.status[id].trk?.b ?? 0) >= 2).length
  expect(benched).toBeGreaterThan(ids.length * 0.3)   // 평균 근처 이상인 야수는 두 해 연속 벤치로 센다
})
test('시즌 사건: 시장 가치가 지난해의 절반이면 금전형이 안정형으로 옮겨 간다', () => {
  const w = newWorld(1); season(w)
  const ids = hitters(w)
  for (const id of ids) { w.status[id].lean = { pay: 'money' }; w.stats[id] = gsLine(80) }
  seasonLean(w)   // 지난해 값 기록
  for (const id of ids) w.status[id].trk = { ...w.status[id].trk, m: (w.status[id].trk?.m ?? 1) * 3 }   // 지난해 값을 세 배로 → 올해는 급락
  w.year++
  seasonLean(w)
  const moved = ids.filter(id => leaningsOf(w, id).pay === 'security').length / ids.length
  expect(moved).toBeGreaterThan(0.15); expect(moved).toBeLessThan(0.4)   // 중간(25%)
})
test('시즌 사건: 우승한 팀의 선수는 우승 횟수가 늘고 첫 우승에 충성형이 늘며, 내 선수는 건드리지 않는다', () => {
  const w = newWorld(1)
  const ids = TEAMS.flatMap(t => w.clubs[clubKey(t.id, 'MLB')]).filter(id => id !== w.me.playerId)
  for (const id of ids) w.status[id].lean = { loyalty: 'neutral' }
  for (const t of TEAMS) crownChampion(w, t.id)
  expect(ids.every(id => w.status[id].trk?.r === 1)).toBe(true)
  const moved = ids.filter(id => leaningsOf(w, id).loyalty === 'stay').length / ids.length
  expect(Math.abs(moved - 0.25)).toBeLessThan(0.08)
  expect(w.status[w.me.playerId].trk).toBeUndefined()
})
