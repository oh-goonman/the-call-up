import { careerRows } from '../../src/ui/player-dialog'
import { closeSeason } from '../../src/career/archive'
import { enterLevel, levelStats } from '../../src/career/level-stats'
import { expect, test } from 'vitest'
import { playScheduledGame } from '../../src/career/day'
import { clubKey, emptyStat } from '../../src/career/world'
import { TEAMS } from '../../src/data/teams'
import { recordTables, seasonLine } from '../../src/ui/records'
import { newWorld } from '../career/fixtures'

const hitter = () => {
  const s = emptyStat()
  s.g = 10; Object.assign(s.bat, { pa: 45, ab: 40, h: 12, d: 2, t: 1, hr: 3, bb: 4, sf: 1, k: 8 })
  return s
}

test('타자 표: 비율 기록과 레벨별 통산', () => {
  const w = newWorld(1)
  w.me.splits = [
    { year: 2027, teamId: 'LAD', level: 'AAA', stat: hitter() },
    { year: 2027, teamId: 'LAD', level: 'MLB', stat: hitter() },
  ]
  w.stats[w.me.playerId] = emptyStat()
  for (const k of ['pa', 'ab', 'h', 'd', 't', 'hr', 'bb', 'sf', 'k'] as const) w.stats[w.me.playerId].bat[k] = hitter().bat[k] * 2
  w.stats[w.me.playerId].g = 20
  const t = recordTables(w)
  const col = (name: string) => t.head.indexOf(name)

  expect(t.season).toHaveLength(2)
  const row = t.season[0].slice(3)
  expect([row[col('AVG')], row[col('OBP')], row[col('SLG')], row[col('OPS')]]).toEqual(['.300', '.356', '.625', '.981'])
  expect(t.career).toHaveLength(2)
  expect(t.career[0][col('G') + 1]).toBe(10)
})

test('나누기 전 기록은 한 줄로 남고 투수의 승패는 -', () => {
  const w = newWorld(1)
  w.players[w.me.playerId].position = 'P'
  const old = emptyStat(); old.g = 5; old.gs = 5; old.pitch.outs = 37; old.pitch.r = 6; old.pitch.h = 10; old.pitch.bb = 4
  delete (old.pitch as Partial<typeof old.pitch>).w
  w.me.seasons = [{ year: 2027, teamId: 'LAD', level: 'AA', stat: old }]
  w.year = 2028
  const t = recordTables(w)
  const row = t.season[0]
  const col = (name: string) => row[3 + t.head.indexOf(name)]
  expect(row[2]).toBe('-')
  expect([col('W'), col('SV'), col('IP'), col('ERA'), col('WHIP')]).toEqual(['-', '-', '12.1', '4.38', '1.14'])
})

test('내 경기 기록은 소속별로 쌓인다', () => {
  const w = newWorld(1)
  const me = w.me
  const g = w.schedule.flatMap(d => d.games).find(x => x.level === me.level && (x.home === me.teamId || x.away === me.teamId))!
  for (let i = 0; i < 10; i++) playScheduledGame(w, g, i * 6, { makeup: false, postseason: false })
  const split = w.me.splits!.find(s => s.teamId === me.teamId && s.level === me.level)!
  expect(levelStats(w, me.playerId)).toEqual([{ level: me.level, stat: split.stat }])
  expect(split.stat.g).toBe(w.stats[me.playerId].g)
  expect(split.stat.bat.pa).toBe(w.stats[me.playerId].bat.pa)
})

test('포스트시즌 기록은 따로 쌓이고 정규시즌 기록에 섞이지 않는다', () => {
  const w = newWorld(1)
  w.me.level = 'MLB'
  const id = w.me.playerId, mlb = w.clubs[clubKey(w.me.teamId, 'MLB')]
  for (const list of Object.values(w.clubs)) if (list.includes(id)) list.splice(list.indexOf(id), 1)
  mlb.push(id)
  Object.assign(w.players[id].bat, { contact: 99, power: 99, eye: 99, speed: 99, fielding: 99, arm: 99 }) // 선발에 들어야 기록이 남는다
  const other = TEAMS.find(t => t.id !== w.me.teamId)!.id
  for (let i = 0; i < 10; i++) playScheduledGame(w, { level: 'MLB', home: w.me.teamId, away: other }, i * 6, { makeup: false, postseason: true })
  expect(w.stats[id]?.g ?? 0).toBe(0)
  expect(w.me.splits ?? []).toEqual([])
  expect(w.me.postSplits![0].stat.g).toBeGreaterThan(0)
  expect(recordTables(w).post).toHaveLength(1)
})

test('하루 화면의 시즌 성적 한 줄', () => {
  const w = newWorld(1)
  delete w.stats[w.me.playerId]
  expect(seasonLine(w).map(([k]) => k)).toEqual(['경기', '타수', '안타', '홈런', '타점', '도루', '타율', '출루율', 'OPS'])
  expect(w.stats[w.me.playerId]).toBeUndefined() // 그리기만 하는 것은 저장을 바꾸지 않는다
  w.stats[w.me.playerId] = hitter()
  expect(Object.fromEntries(seasonLine(w))).toMatchObject({ 경기: 10, 타수: 40, 안타: 12, 홈런: 3, 타율: '.300' })
})
test('seasonLine: 지금 뛰는 레벨의 성적만 보여 준다', () => {
  const w = newWorld(1, { age: 23 }), year = w.year, teamId = w.me.teamId
  const at = (g: number) => ({ ...emptyStat(), g })
  w.me.splits = [{ year, teamId, level: 'AA', stat: at(40) }, { year, teamId, level: 'AAA', stat: at(3) }]
  w.stats[w.me.playerId] = at(43)
  const games = () => seasonLine(w)[0]![1]
  w.me.level = 'AAA'; expect(games()).toBe(3)
  w.me.level = 'AA'; expect(games()).toBe(40)
  w.me.level = 'MLB'; expect(games()).toBe(0)
  w.me.splits = []; expect(games()).toBe(43)
})

test('기록실과 은퇴 후 정보 창 모두 시즌의 레벨별 원본을 보여 준다', async () => {
  const w = newWorld(1), id = w.me.playerId
  enterLevel(w, id, 'AAA')
  w.stats[id] = hitter()
  enterLevel(w, id, 'MLB')
  w.stats[id].g += 3
  expect(recordTables(w).season.map(r => r[3])).toEqual([10, 3])
  closeSeason(w)
  delete w.players[id]
  w.stats = {}; w.year++
  const store = { getItem: () => null, setItem: () => {}, removeItem: () => {} }
  const { name, rows } = await careerRows(store, w, id)
  expect(name).toBe('김테스트')
  expect(rows.map(r => r.slice(2, 4))).toEqual([['AAA', 10], ['MLB', 3]])
})
