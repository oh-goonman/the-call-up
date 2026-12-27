import { pickPostRoster, setPostRosters } from '../../../src/career/post-roster'
import type { PostseasonState } from '../../../src/career/postseason'
import { clubKey, isPitcher, type World } from '../../../src/career/world'
import { newWorld } from '../../support/career'

const TEAM = 'LAD', OTHER = 'SF'
/** 내 팀과 상대가 와일드카드에서 맞붙는 포스트시즌 */
function post(w: World): PostseasonState {
  w.phase = 'postseason'
  return (w.postseason = { seeds: { AL: [], NL: [TEAM, OTHER] }, round: 'WC', champion: null, eliminated: [],
    series: [{ round: 'WC', league: 'NL', high: TEAM, low: OTHER, wins: { high: 0, low: 0 }, need: 2, games: 0, winner: null }] })
}
const setAll = (w: World, id: string, v: number) => { const p = w.players[id]; for (const r of [p.bat, p.pitch]) if (r) for (const k of Object.keys(r)) (r as Record<string, number>)[k] = v }

test('포스트시즌 26인: 투수 13·야수 13, 포수 둘과 모든 수비 위치, 다친 선수는 빠지고 40인 AAA의 강한 선수는 든다', () => {
  const w = newWorld(1), mlb = w.clubs[clubKey(TEAM, 'MLB')], aaa = w.clubs[clubKey(TEAM, 'AAA')]
  const hurt = mlb.find(id => isPitcher(w, id))!
  w.status[hurt].injury = { name: 't', daysLeft: 5, spec: { name: 't', severity: 'minor', minDays: 2, maxDays: 9 } }
  const ace = aaa.find(id => isPitcher(w, id))!; setAll(w, ace, 95); if (!w.forty[TEAM].includes(ace)) w.forty[TEAM].push(ace)
  const r = pickPostRoster(w, TEAM)
  expect(r).toHaveLength(26)
  expect(r.filter(id => isPitcher(w, id))).toHaveLength(13)
  expect(r.filter(id => w.players[id].position === 'C').length).toBeGreaterThanOrEqual(2)
  expect(r).not.toContain(hurt); expect(r).toContain(ace)
})

test('라운드가 시작되면 명단을 맞추고 내 팀 명단을 발표하며, 내 선수도 빠질 수 있다(승강 면담은 열지 않는다)', () => {
  const w = newWorld(1)
  // 내 선수를 내 팀 메이저의 약한 야수로 둔다
  for (const k of Object.keys(w.clubs) as (keyof typeof w.clubs)[]) w.clubs[k] = w.clubs[k].filter(id => id !== w.me.playerId)
  w.me.teamId = TEAM; w.me.level = 'MLB'; w.clubs[clubKey(TEAM, 'MLB')].push(w.me.playerId); setAll(w, w.me.playerId, 5)
  w.me.role = { role: 'specialist', plan: 'play', teamId: TEAM, level: 'MLB', year: w.year }
  post(w)
  const events = setPostRosters(w)
  expect(events[0]).toMatchObject({ title: '와일드카드 명단 발표', from: 'front' }); expect(events[0].roster!.length).toBeGreaterThan(0)
  expect(events.some(e => e.kind === 'demotion')).toBe(true)
  expect(w.me.level).toBe('AAA'); expect(w.clubs[clubKey(TEAM, 'AAA')]).toContain(w.me.playerId)
  expect(w.me.role!.level).toBe('AAA') // 방침은 따라 옮긴다: 강등 면담이 열리지 않는다
  const mlb = w.clubs[clubKey(TEAM, 'MLB')].filter(id => w.status[id].il === null)
  expect(mlb).toHaveLength(26)
  expect(w.clubs[clubKey(OTHER, 'MLB')].filter(id => w.status[id].il === null)).toHaveLength(26) // 상대도 맞춘다
})
