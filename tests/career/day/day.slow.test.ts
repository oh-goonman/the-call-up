import { clubKey, type World } from '../../../src/career/world'
import { playDay, playFirst, playSecond, playScheduledGame, endOfDay } from '../../../src/career/day'
import { fromJson, toJson } from '../../../src/save'
import { buildSide, managerOptions, snapshotSide } from '../../../src/career/lineup'
import { GAMES_PER_LEVEL } from '../../../src/career/rules'
import { TEAMS } from '../../../src/data/teams'
import { newWorld } from '../../support/career'

const club = (w: World, team: string) => w.clubs[clubKey(team, 'MLB')]

test('playDay는 dayIndex를 1 올리고 기록과 순위를 반영한다', () => {
  const w = newWorld(1)
  const rep = playDay(w)
  expect(w.dayIndex).toBe(1); expect(rep.dayIndex).toBe(0)
  expect(rep.games).toBeGreaterThan(40) // MLB 15 + 마이너 4개 레벨(ROK 제외) 약 60경기 안팎에서 우천 제외
  const mlb = TEAMS.map(t => w.standings[clubKey(t.id, 'MLB')])
  expect(mlb.reduce((a, s) => a + s.w, 0)).toBe(mlb.reduce((a, s) => a + s.l, 0))
})
test('경기 후 출전 선수 피로가 오르고, 쉰 선수는 0 아래로 내려가지 않는다', () => {
  const w = newWorld(1)
  playDay(w)
  const fat = club(w, 'LAD').map(id => w.status[id].fatigue)
  expect(Math.max(...fat)).toBeGreaterThan(0); expect(Math.min(...fat)).toBeGreaterThanOrEqual(0)
})
test('부상 선수는 경기 기록(batting/pitching)에 나오지 않는다', () => {
  const w = newWorld(1)
  const ids = club(w, 'LAD')
  const hurt = [...ids.filter(id => w.players[id].position !== 'P').slice(0, 2), ...ids.filter(id => w.players[id].position === 'P').slice(0, 3)]
  for (const id of hurt) w.status[id].injury = { name: 't', daysLeft: 50, spec: { name: 't', severity: 'major', minDays: 41, maxDays: 120 } }
  const g = { level: 'MLB' as const, home: 'LAD', away: 'SF' }
  for (let d = 0; d < 5; d++) {
    const out = playScheduledGame(w, g, d, { makeup: false, postseason: false })!
    for (const id of hurt) { expect(out.result.batting[id]).toBeUndefined(); expect(out.result.pitching[id]).toBeUndefined() }
  }
})
test('부상은 하루마다 줄어 0이 되면 풀리고, 내 선수면 myRecovered', () => {
  const w = newWorld(1)
  w.status[w.me.playerId].injury = { name: 't', daysLeft: 2, spec: { name: 't', severity: 'minor', minDays: 2, maxDays: 10 } }
  expect(endOfDay(w, new Set()).myRecovered).toBe(false)
  expect(w.status[w.me.playerId].injury!.daysLeft).toBe(1)
  expect(endOfDay(w, new Set()).myRecovered).toBe(true)
  expect(w.status[w.me.playerId].injury).toBeNull()
})
test('포스트시즌 경기는 stats·standings를 건드리지 않는다', () => {
  const w = newWorld(1)
  const before = JSON.stringify([w.stats, w.standings])
  playScheduledGame(w, { level: 'MLB', home: 'LAD', away: 'SF' }, 0, { makeup: false, postseason: true })
  expect(JSON.stringify([w.stats, w.standings])).toBe(before)
})
test('같은 월드 두 번 돌리면 결과가 같다(결정성)', () => {
  const a = newWorld(1), b = newWorld(1)
  for (let i = 0; i < 20; i++) { playDay(a); playDay(b) }
  expect(JSON.stringify([a.stats, a.standings, a.status, a.makeups, a.rngState])).toBe(JSON.stringify([b.stats, b.standings, b.status, b.makeups, b.rngState]))
})

test('playDay는 mySide의 선발과 타순으로 내 팀의 첫 경기만 치른다', () => {
  const w = newWorld(1)
  const { teamId, level, playerId } = w.me
  w.players[playerId].bat = { contact: 99, power: 99, eye: 99, speed: 99, fielding: 99, arm: 99 }
  const side = buildSide(w, teamId, level, 0)
  const other = managerOptions(w, side, 0).starterIds.find(id => id !== side.startingPitcher.id)!
  const mySide = { ...snapshotSide(side), starterId: other }
  expect(mySide.lineup.map(s => s.id)).toContain(playerId)
  w.status[playerId].fatigue = 100
  w.makeups[0] = [{ level, home: teamId, away: teamId === 'SF' ? 'LAD' : 'SF' }] // 더블헤더 첫 경기
  const report = playDay(w, { mySide })
  expect(report.myGame!.played).toBe(true)
  expect(w.stats[other].gs).toBe(1)
  expect(w.stats[playerId].gs).toBe(1) // 두 번째 경기는 평소대로(피로한 내 선수는 선발 제외)
})

test('더블헤더: playFirst는 내 2차전 앞에서 멈추고, 저장했다 이어 치러도 한 번에 치른 날과 같다', () => {
  for (const level of ['A', 'MLB'] as const) { // MLB는 더블헤더 추가 인원이 붙는다
    const dh = (w: World) => {
      w.me.level = level
      if (!w.clubs[clubKey(w.me.teamId, level)].includes(w.me.playerId)) for (const l of ['ROK', 'A', 'A+', 'AA', 'AAA', 'MLB'] as const) {
        const k = clubKey(w.me.teamId, l); w.clubs[k] = w.clubs[k].filter(id => id !== w.me.playerId)
      }
      if (!w.clubs[clubKey(w.me.teamId, level)].includes(w.me.playerId)) w.clubs[clubKey(w.me.teamId, level)].push(w.me.playerId)
      w.makeups[0] = [{ level, home: w.me.teamId, away: w.me.teamId === 'SF' ? 'LAD' : 'SF' }]
      return w
    }
    const a = dh(newWorld(1)), b = dh(newWorld(1))
    const whole = playDay(a)
    const first = playFirst(b)
    expect(b.midday).toBeDefined(); expect(b.dayIndex).toBe(0)
    expect(first.myGame).toEqual(whole.myGame); expect(first.myGame2).toBeUndefined()
    const mine = b.standings[clubKey(b.me.teamId, level)]
    expect(mine.w + mine.l).toBe(1) // 2차전은 아직이다
    const loaded = fromJson(toJson(b)); if (!loaded.ok) throw new Error('load')
    const c = loaded.world
    const rest = playSecond(c)
    expect(c.midday).toBeUndefined(); expect(c.dayIndex).toBe(1)
    expect(rest.myGame2).toEqual(whole.myGame2)
    // 저장 왕복은 상태 표기를 다듬으므로 한 번에 치른 쪽도 왕복해 견준다
    const same = fromJson(toJson(a)); if (!same.ok) throw new Error('load')
    // 키 순서는 보지 않는다: 저장 뒤에 처음 생기는 항목(등번호 안내·내 기록)은 만들어진 차례만 다르다
    const sorted = (_: string, v: unknown) => v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([x], [y]) => (x < y ? -1 : 1))) : v
    const pick = (w: World) => JSON.stringify([w.stats, w.standings, w.status, w.clubs, w.makeups, w.rngState]) + JSON.stringify(w.me, sorted)
    expect(pick(c)).toBe(pick(same.world))
  }
})

test('mySide의 선수가 경기 레벨의 클럽에 없으면 쓰지 않는다', () => {
  const w = newWorld(1)
  const { teamId } = w.me
  const mySide = snapshotSide(buildSide(w, teamId, 'MLB', 0))
  const out = playScheduledGame(w, { level: 'AAA', home: teamId, away: teamId === 'SF' ? 'LAD' : 'SF' }, 0, { makeup: false, postseason: false, mySide })!
  for (const id of club(w, teamId)) { expect(out.result.batting[id]).toBeUndefined(); expect(out.result.pitching[id]).toBeUndefined() }
})
test('mySide를 복원하지 못하면 call을 적용한다', () => {
  const w = newWorld(1)
  const { teamId } = w.me
  const side = buildSide(w, teamId, 'MLB', 0)
  const starterId = managerOptions(w, side, 0).starterIds.find(id => id !== side.startingPitcher.id)!
  const mySide = { ...snapshotSide(side), benchIds: ['nobody'] }
  const call = { swaps: [], order: null, starterId, plan: null }
  playScheduledGame(w, { level: 'MLB', home: teamId, away: teamId === 'SF' ? 'LAD' : 'SF' }, 0, { makeup: false, postseason: false, call, mySide })
  expect(w.stats[starterId].gs).toBe(1)
})

test('(RF4) 시즌 전체: 우천 재편성·취소 후 경기 수·기록 합계가 맞고 한 클럽이 하루 3경기 이상 하지 않는다', () => {
  const w = newWorld(1)
  // 더블헤더 임시 콜업을 끈다: 아래 합계는 선수 기록이 한 레벨에서만 쌓인다고 본다
  for (const t of TEAMS) w.forty[t.id] = w.forty[t.id].filter(id => club(w, t.id).includes(id))
  const t0 = Date.now()
  let maxPerDay = 0
  for (let d = 0; d < w.schedule.length; d++) {
    const counts = new Map<string, number>()
    for (const g of [...(w.makeups[d] ?? []), ...w.schedule[d].games]) for (const t of [g.home, g.away]) {
      const k = clubKey(t, g.level); counts.set(k, (counts.get(k) ?? 0) + 1)
    }
    maxPerDay = Math.max(maxPerDay, ...counts.values(), 0)
    playDay(w)
  }
  const secs = (Date.now() - t0) / 1000
  console.log(`시즌 전체 시뮬레이션: ${secs.toFixed(1)}초`)
  expect(maxPerDay).toBeLessThanOrEqual(2)
  expect(Object.values(w.makeups).flat()).toEqual([]) // 재편성은 모두 처리됨
  for (const [level, n] of Object.entries(GAMES_PER_LEVEL)) for (const t of TEAMS) {
    const s = w.standings[clubKey(t.id, level as 'MLB')]
    expect(s.w + s.l).toBeLessThanOrEqual(n)
    if (level === 'MLB') expect(s.w + s.l).toBeGreaterThanOrEqual(150)
  }
  const mlb = TEAMS.map(t => w.standings[clubKey(t.id, 'MLB')])
  expect(mlb.reduce((a, s) => a + s.w, 0)).toBe(mlb.reduce((a, s) => a + s.l, 0))
  const ids = TEAMS.flatMap(t => club(w, t.id))
  const bat = ids.reduce((a, id) => a + (w.stats[id]?.bat.r ?? 0), 0), pit = ids.reduce((a, id) => a + (w.stats[id]?.pitch.r ?? 0), 0)
  expect(bat).toBe(mlb.reduce((a, s) => a + s.rs, 0)); expect(pit).toBe(mlb.reduce((a, s) => a + s.ra, 0))
  for (const st of Object.values(w.status)) { expect(st.fatigue).toBeGreaterThanOrEqual(0); expect(st.fatigue).toBeLessThanOrEqual(100) }
  expect(secs).toBeLessThan(300) // 크게 느려졌을 때만 잡는다(단독 약 40초). 노트북이 열로 느려지면 몇 배가 되므로 정밀한 속도는 npm run lab -- bench로 본다
}, 400_000)

test('mySide를 복원하면 call은 무시된다', () => {
  const w = newWorld(1)
  const { teamId } = w.me
  const side = buildSide(w, teamId, 'MLB', 0)
  const other = managerOptions(w, side, 0).starterIds.find(id => id !== side.startingPitcher.id)!
  const call = { swaps: [], order: null, starterId: side.startingPitcher.id, plan: null }
  playScheduledGame(w, { level: 'MLB', home: teamId, away: teamId === 'SF' ? 'LAD' : 'SF' }, 0, { makeup: false, postseason: false, call, mySide: { ...snapshotSide(side), starterId: other } })
  expect(w.stats[other].gs).toBe(1); expect(w.stats[side.startingPitcher.id]?.gs ?? 0).toBe(0)
})
