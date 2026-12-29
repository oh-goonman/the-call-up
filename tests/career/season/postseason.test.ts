import { postseasonTeams, playPostseasonDay, seedPostseason, type Round } from '../../../src/career/postseason'
import { clubKey, type World } from '../../../src/career/world'
import { stepDay } from '../../../src/career/career'
import { ruleDecisions } from '../../../src/career/decisions'
import { seasonLine } from '../../../src/ui/records'
import { inMyPostseason, postRows } from '../../../src/ui/schedule'
import { hashSeed } from '../../../src/sim/rng'
import { TEAMS } from '../../../src/data/teams'
import { newWorld } from '../../support/career'

function seasoned(seed = 1): World {
  const w = newWorld(seed)
  for (const t of TEAMS) {
    const win = 60 + (hashSeed(seed, t.id) % 40)
    w.standings[clubKey(t.id, 'MLB')] = { w: win, l: 162 - win, rs: 700 + (hashSeed('rs', t.id) % 200), ra: 700 + (hashSeed('ra', t.id) % 200) }
  }
  return w
}
const pct = (w: World, id: string) => { const s = w.standings[clubKey(id, 'MLB')]; return s.w / (s.w + s.l) }
const cmp = (w: World) => (a: string, b: string) => pct(w, b) - pct(w, a) || (w.standings[clubKey(b, 'MLB')].rs - w.standings[clubKey(b, 'MLB')].ra) - (w.standings[clubKey(a, 'MLB')].rs - w.standings[clubKey(a, 'MLB')].ra) || a.localeCompare(b)

test('시드: 리그당 6팀, 지구 우승 3팀이 시드 1~3', () => {
  const w = seasoned()
  const st = seedPostseason(w)
  for (const lg of ['AL', 'NL'] as const) {
    const teams = TEAMS.filter(t => t.league === lg)
    expect(st.seeds[lg]).toHaveLength(6); expect(new Set(st.seeds[lg]).size).toBe(6)
    const winners = (['East', 'Central', 'West'] as const).map(d => teams.filter(t => t.division === d).map(t => t.id).sort(cmp(w))[0])
    expect([...st.seeds[lg].slice(0, 3)].sort()).toEqual([...winners].sort())
    expect(st.seeds[lg].slice(0, 3)).toEqual([...winners].sort(cmp(w)))
    const rest = teams.map(t => t.id).filter(id => !winners.includes(id)).sort(cmp(w)).slice(0, 3)
    expect(st.seeds[lg].slice(3)).toEqual(rest)
  }
  expect(postseasonTeams(st)).toHaveLength(12)
  expect(st.round).toBe('WC'); expect(st.champion).toBeNull()
})
test('와일드카드는 3 vs 6, 4 vs 5이고 시드 1·2는 쉰다', () => {
  const st = seedPostseason(seasoned())
  for (const lg of ['AL', 'NL'] as const) {
    const s = st.series.filter(x => x.round === 'WC' && x.league === lg)
    expect(s.map(x => [x.high, x.low])).toEqual([[st.seeds[lg][2], st.seeds[lg][5]], [st.seeds[lg][3], st.seeds[lg][4]]])
    expect(s.every(x => x.need === 2)).toBe(true)
    for (const x of s) { expect(x.high).not.toBe(st.seeds[lg][0]); expect(x.high).not.toBe(st.seeds[lg][1]) }
  }
})
test('끝까지 돌리면 라운드별 시리즈 수·길이·챔피언이 맞고 40일 안에 끝난다', () => {
  const w = seasoned(); w.postseason = seedPostseason(w); w.phase = 'postseason'
  const stats = JSON.stringify([w.stats, w.standings])
  let days = 0, done = false
  while (!done && days < 40) { done = playPostseasonDay(w).finished; days++ }
  expect(done).toBe(true); expect(days).toBeLessThanOrEqual(40)
  expect(JSON.stringify([w.stats, w.standings])).toBe(stats) // 포스트시즌은 stats·standings를 건드리지 않는다
  const st = w.postseason!
  const count = (r: Round, lg?: string) => st.series.filter(s => s.round === r && (!lg || s.league === lg)).length
  expect([count('WC', 'AL'), count('WC', 'NL'), count('DS', 'AL'), count('DS', 'NL'), count('CS', 'AL'), count('CS', 'NL'), count('WS')]).toEqual([2, 2, 2, 2, 1, 1, 1])
  const need: Record<Round, number> = { WC: 2, DS: 3, CS: 4, WS: 4 }
  for (const s of st.series) {
    expect(s.need).toBe(need[s.round]); expect(s.winner).not.toBeNull()
    const [w1, w2] = s.winner === s.high ? [s.wins.high, s.wins.low] : [s.wins.low, s.wins.high]
    expect(w1).toBe(s.need); expect(w2).toBeLessThan(s.need); expect(s.games).toBe(w1 + w2)
    expect(s.games).toBeLessThanOrEqual(2 * s.need - 1)
  }
  expect(st.round).toBe('done'); expect(st.champion).toBe(st.series.find(s => s.round === 'WS')!.winner)
  expect(postseasonTeams(st)).toContain(st.champion)
  // 탈락한 팀은 이후 라운드의 시리즈에 나오지 않는다
  const order: Round[] = ['WC', 'DS', 'CS', 'WS']
  for (const s of st.series) {
    const loser = s.winner === s.high ? s.low! : s.high
    expect(st.eliminated).toContain(loser)
    for (const later of st.series.filter(x => order.indexOf(x.round) > order.indexOf(s.round))) expect([later.high, later.low]).not.toContain(loser)
  }
  expect(st.eliminated).toHaveLength(11)
})
test('끝난 뒤에 다시 부르면 아무것도 하지 않는다', () => {
  const w = seasoned(2); w.postseason = seedPostseason(w)
  while (!playPostseasonDay(w).finished) { /* 진행 */ }
  const day = w.dayIndex
  expect(playPostseasonDay(w).finished).toBe(true); expect(w.dayIndex).toBe(day)
})

test('MLB 포스트시즌의 내 경기는 그날 결과와 최근 경기에 남고, 정규시즌 기록과 기용 판단에는 섞이지 않는다', async () => {
  const w = seasoned(), me = w.me.playerId, team = w.me.teamId
  for (const ids of Object.values(w.clubs)) { const i = ids.indexOf(me); if (i >= 0) ids.splice(i, 1) }
  w.clubs[clubKey(team, 'MLB')].push(me); w.me.level = 'MLB'
  w.dayIndex = w.schedule.length; w.phase = 'postseason'; w.postseason = seedPostseason(w)
  // 첫날부터 뛰도록 와일드카드 한 자리에 내 팀을 넣는다(상위 시드는 첫 라운드를 쉰다)
  const ps = w.postseason, lg = TEAMS.find(t => t.id === team)!.league
  if (!ps.seeds[lg].slice(2).includes(team)) {
    const first = ps.series.find(x => x.round === 'WC' && x.league === lg)!
    ps.seeds[lg] = ps.seeds[lg].map(id => (id === first.high ? team : id === team ? first.high : id))
    first.high = team
  }
  const log = JSON.stringify(w.me.log ?? []), scouted = w.me.scout?.rows.length ?? 0
  let report = null
  for (let i = 0; i < 5 && (!report || report.myGame!.postponed); i++) report = (await stepDay(w, { kind: 'rest' }, ruleDecisions, { fast: true })).report
  const g = report!.myGame!
  expect(g.post).toBe(true); expect([g.home, g.away]).toContain(team)
  expect(w.me.postLog).toHaveLength(1)
  expect(postRows(w)[0]).toMatchObject({ day: report!.dayIndex, opponent: { teamId: g.home === team ? g.away : g.home, level: 'MLB' } })
  expect(JSON.stringify(w.me.log ?? [])).toBe(log)
  expect(seasonLine(w)[0][1]).toBe(w.me.postSplits?.[0]?.stat.g ?? 0)
  expect(w.me.scout?.rows.length ?? 0).toBe(scouted) // 분석 기록에는 넣지 않는다
  expect(inMyPostseason(w)).toBe(true)
  w.postseason!.seeds = { AL: [], NL: [] } // 진출하지 못한 팀은 정규시즌 성적을 그대로 본다
  expect(inMyPostseason(w)).toBe(false)
})
