import { adjustForStarter } from '../../src/career/platoon-order'
import { orderToday, RETURN_DAYS } from '../../src/career/batting-order'
import { absDay } from '../../src/career/form'
import { buildSide } from '../../src/career/lineup'
import type { Era } from '../../src/career/staff'
import { persona } from '../../src/career/form'
import { TEAMS } from '../../src/data/teams'
import { newWorld } from './fixtures'

const setStyle = (w: ReturnType<typeof newWorld>, team: string, order: Era, bench: Era) => { w.managers = { [team]: { style: { order, pitching: 'classic', bench }, since: w.year, n: 1 } } }
const lefty = (w: ReturnType<typeof newWorld>, team: string) => { const p = w.players[w.clubs[`${team}:MLB`].find(id => w.players[id].position === 'P')!]; return { ...p, throws: 'L' as const } }

test('전통 감독은 상대 선발이 누구든 라인업을 그대로 둔다', () => {
  const w = newWorld(1); setStyle(w, 'NYY', 'classic', 'classic')
  const side = buildSide(w, 'NYY', 'MLB', 10)
  expect(adjustForStarter(w, side, lefty(w, 'SF'))).toBe(side)
})

test('현대 감독은 상성에 따라 6~8번 순서나 선발을 바꾸되 같은 9명 자리를 지킨다', () => {
  const w = newWorld(1); setStyle(w, 'NYY', 'analytic', 'analytic')
  const side = buildSide(w, 'NYY', 'MLB', 10), got = adjustForStarter(w, side, lefty(w, 'SF'))
  expect(got.lineup).toHaveLength(9)
  expect(got.lineup.map(s => s.position).sort()).toEqual(side.lineup.map(s => s.position).sort()) // 포지션은 그대로
  expect(new Set([...got.lineup, ...got.bench].map(x => ('player' in x ? x.player : x).id)).size).toBe(side.lineup.length + side.bench.length) // 선수가 늘거나 사라지지 않는다
  for (const i of [0, 1, 2, 3, 4, 8]) if (got.lineup[i].player.id !== side.lineup[i].player.id) expect(got.lineup[i].position).toBe(side.lineup[i].position) // 1~5·9번 칸은 선발 교체 말고는 순서가 같다
})

test('내 선수는 상성 조정에서 빠지지 않고 자리를 지킨다', () => {
  const w = newWorld(1), team = w.me.teamId; setStyle(w, team, 'analytic', 'analytic')
  const side = buildSide(w, team, w.me.level, 10), at = side.lineup.findIndex(s => s.player.id === w.me.playerId)
  const got = adjustForStarter(w, side, lefty(w, 'SF'))
  expect(got.lineup.findIndex(s => s.player.id === w.me.playerId)).toBe(at)
})

test('부상에서 돌아온 지 3일 안인 선수는 하위 타선(7번 이후)에서 시작한다', () => {
  const w = newWorld(1); w.phase = 'season'; w.dayIndex = 20; setStyle(w, 'NYY', 'classic', 'classic')
  const side = buildSide(w, 'NYY', 'MLB', 20), star = side.lineup[3].player
  w.status[star.id].returnDay = absDay(w) - 1
  const placed = orderToday(w, 'NYY', side.lineup, side.lineup.map(s => s.player.id), () => 0)
  expect(placed.findIndex(s => s.player.id === star.id)).toBe(8)
  w.status[star.id].returnDay = absDay(w) - RETURN_DAYS - 1
  expect(orderToday(w, 'NYY', side.lineup, side.lineup.map(s => s.player.id), () => 0).findIndex(s => s.player.id === star.id)).toBe(3) // 3일이 지나면 원래 칸
})

test('연패 중 인내심 낮은 감독은 1·2·4번을 다시 짜지만 큰 경기(포스트시즌)에는 그러지 않는다', () => {
  const w = newWorld(1); w.phase = 'season'; w.dayIndex = 30
  const team = TEAMS.find(t => persona(w, 'manager', t.id).patience < 0.4)!.id
  setStyle(w, team, 'classic', 'classic')
  const side = buildSide(w, team, 'MLB', 30), ids = side.lineup.map(s => s.player.id)
  for (const id of ids.slice(0, 9)) w.status[id].form = ids.indexOf(id) >= 5 ? 5 : 0 // 6번 이하가 타격감이 좋다
  const calm = orderToday(w, team, side.lineup, ids, () => 0).map(s => s.player.id)
  w.standings[`${team}:MLB`].last = 'LLLLLLLLLL'
  const skid = orderToday(w, team, side.lineup, ids, () => 0).map(s => s.player.id)
  expect(new Set(skid).size).toBe(9); expect(skid.slice(4, 9).sort()).toEqual(calm.slice(4, 9).sort()) // 건드리는 칸은 1·2·4번뿐
  w.phase = 'postseason'
  expect(orderToday(w, team, side.lineup, ids, () => 0).map(s => s.player.id)).toEqual(calm)
})
