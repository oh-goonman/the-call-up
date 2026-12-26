import { opinionsFor } from '../../src/career/opinions'
import { refreshPen } from '../../src/career/pen'
import { clubKey, type World } from '../../src/career/world'
import { newWorld, pitcherInput } from './fixtures'

const say = (w: World, duty: Parameters<typeof opinionsFor>[1], kind: Parameters<typeof opinionsFor>[4], arg?: string, dir: 'more' | 'less' = 'more') =>
  Object.fromEntries(opinionsFor(w, duty, dir, arg, kind).opinions.map(o => [o.role, o]))
const club = (w: World) => w.clubs[clubKey(w.me.teamId, w.me.level)]
const setAll = (r: object, v: number) => { for (const k of Object.keys(r)) (r as Record<string, number>)[k] = v }

test('불펜 보직 요청: 분석팀은 그 보직 적합도 순위를, 코치는 그 보직에 필요한 능력을 말한다', () => {
  const w = newWorld(1, pitcherInput); w.phase = 'season'
  const me = w.players[w.me.playerId]; setAll(me.pitch!, 95); me.pitch!.stamina = 20; me.pitch!.control = 30 // 구위형 불펜(체력·제구는 약하다)
  refreshPen(w)
  const strong = say(w, 'penRole', 'role', 'closer')
  expect(strong.analyst.text).toContain('가장 높습니다'); expect(strong.analyst.stance).toBeGreaterThan(0)
  expect(strong.coach.text).toContain('뒷문을 맡길 만합니다')
  expect(say(w, 'penRole', 'role', 'long').coach.text).toContain('체력이 부족합니다') // 길게 던지기에는 약하다
  setAll(me.pitch!, 5); me.pitch!.stamina = 20
  const weak = say(w, 'penRole', 'role', 'closer')
  expect(weak.analyst.stance).toBeLessThan(0); expect(weak.coach.text).toContain('부족합니다')
})

test('선발 기회 요청: 코치는 같은 자리 경쟁자와 견준 기량을 말한다', () => {
  const w = newWorld(1); w.phase = 'season'
  const me = w.players[w.me.playerId]
  const rivals = club(w).filter(id => id !== w.me.playerId && w.players[id].position === me.position)
  setAll(me.bat, 30); for (const id of rivals) setAll(w.players[id].bat, 80)
  expect(say(w, 'start', 'start').coach.text).toContain('기량 차이가 있습니다')
  setAll(me.bat, 95); for (const id of rivals) setAll(w.players[id].bat, 40)
  const good = say(w, 'start', 'start').coach
  expect(good.text).toContain('경쟁자보다 낫습니다'); expect(good.stance).toBeGreaterThan(0)
})

test('타순 요청: 분석팀은 가려는 자리의 역할과 타격 성향을 견준다(하위 타선에서 올리면 중심 타선의 장타력)', () => {
  const w = newWorld(1); w.phase = 'season'
  const me = w.players[w.me.playerId], key = clubKey(w.me.teamId, w.me.level)
  w.me.log = Array.from({ length: 6 }, (_, d) => ({ y: w.year, d, club: key, played: true, started: true, slot: 7, role: null, bat: null, pitch: null }))
  me.bat.power = 99
  const up = say(w, 'order', 'slot', 'up')
  expect(up.analyst.text).toContain('장타력'); expect(up.analyst.stance).toBeGreaterThan(0)
  me.bat.power = 1
  expect(say(w, 'order', 'slot', 'up').analyst.stance).toBeLessThan(0)
})
