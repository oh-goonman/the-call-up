import { expect, test } from 'vitest'
import { byCount, competitiveness, consistency, filterRows, luckRows, perGame, rolling, segments, wobaOf } from '../../src/career/report'
import { aggOf, recordScout, type ScoutRow } from '../../src/career/scout'
import { groupBy } from '../../src/career/scout-view'
import { emptyStat } from '../../src/career/world'
import type { GameResult } from '../../src/sim/game'
import { newWorld } from './fixtures'

const row = (o: Partial<ScoutRow> & { o: string }): ScoutRow => ({ y: 2027, d: 10, lv: 'MLB', opp: 'NYY', park: 'NYY', home: 0, who: 'x', hand: 'R', inn: 3, outs: 1, risp: 0, on: 0, rbi: 0, p: [], ...o })

test('분석 기록에 주자 배치·점수 차·타순·출전 방식·수비 위치·보직·자신감이 남는다', () => {
  const w = newWorld(1), me = w.me.playerId
  w.status[me].form = 2.34
  const result = {
    paLog: [
      { batterId: me, pitcherId: 'p1', o: '1B', bs: 5, df: -2, sl: 3, en: 'PH', ps: 'LF', sp: true, risp: true, on: 2, rbi: 0 },
      { batterId: 'b9', pitcherId: me, o: 'K', bs: 0, df: 3, sl: 9, en: 'S', ps: 'C', sp: false, risp: false, on: 0, rbi: 0 },
    ],
    pitchLog: [{ pa: 1, inning: 7, outs: 2, b: 0, s: 0, target: 12, cell: 12, mph: 93, type: 'four', kind: 'X', res: '1B' }, { pa: 2, inning: 8, outs: 0, b: 2, s: 2, target: 12, cell: 12, mph: 93, type: 'four', kind: 'S' }],
  } as unknown as GameResult
  recordScout(w, result, { home: 'NYY', away: w.me.teamId, level: 'MLB' })
  const [bat, pit] = w.me.scout!.rows
  expect(bat).toMatchObject({ bs: 5, ld: -2, sl: 3, en: 'PH', ps: 'LF', cf: 2.3 }); expect(bat.rl).toBeUndefined()
  expect(pit).toMatchObject({ bs: 0, ld: -3, sl: 9, rl: 'RP' }) // 투수일 때 점수 차는 내 팀(수비) 기준이라 공격 팀 기준의 부호를 뒤집는다
  const g = (dim: Parameters<typeof groupBy>[1]) => groupBy(w, dim).map(x => x.label)
  expect(g('bases')).toEqual(expect.arrayContaining(['1·3루', '주자 없음'])); expect(g('diff')).toEqual(expect.arrayContaining(['1~3점 뒤짐'])); expect(g('entry')).toContain('대타')
  expect(g('count')).toContain('2-2'); expect(g('slot')).toContain('3번'); expect(g('form')).toContain('호조(자신감 +2 이상)'); expect(g('pos')).toContain('LF')
})

test('필터: 기간, 구분 값, 최근 N경기', () => {
  const rows = [row({ o: '1B', d: 1 }), row({ o: 'K', d: 2, opp: 'BOS' }), row({ o: 'OUT', d: 3, opp: 'BOS', risp: 1, bs: 2 }), row({ o: 'HR', d: 4, opp: 'NYY', home: 1 })]
  expect(filterRows(rows, { from: 2027 * 1000 + 2, to: 2027 * 1000 + 3 })).toHaveLength(2)
  expect(filterRows(rows, { dims: { team: ['BOS'], risp: ['득점권'] } })).toHaveLength(1)
  expect(filterRows(rows, { dims: { home: ['홈'] } }).map(r => r.o)).toEqual(['HR'])
  expect(filterRows(rows, { lastGames: 2 }).map(r => r.d)).toEqual([3, 4])
})

test('경기별 집계·추세 구간·일관성', () => {
  // 15경기 평범(타석 4 중 안타 1) → 8경기 호조(4타수 3안타) → 8경기 부진(4타수 0안타)
  const rows: ScoutRow[] = []
  const game = (d: number, hits: number) => { for (let i = 0; i < 4; i++) rows.push(row({ d, opp: `T${d}`, o: i < hits ? '1B' : 'OUT' })) }
  for (let d = 0; d < 15; d++) game(d, 1)
  for (let d = 15; d < 23; d++) game(d, 3)
  for (let d = 23; d < 31; d++) game(d, 0)
  const games = perGame(rows)
  expect(games).toHaveLength(31); expect(games[0].agg.pa).toBe(4)
  const roll = rolling(games, 5), seg = segments(roll, 'bat', 0.1, 4)
  expect(seg.some(s => s.kind === 'hot')).toBe(true); expect(seg.some(s => s.kind === 'cold')).toBe(true)
  expect(segments(roll, 'pit', 0.1, 4).map(s => s.kind)).toEqual(seg.map(s => s.kind === 'hot' ? 'cold' : 'hot')) // 투수는 허용이 적을수록 좋다
  const c = consistency(games)
  expect(c.n).toBe(31); expect(c.sd).toBeGreaterThan(0.2); expect(c.bins.reduce((a, b) => a + b.n, 0)).toBe(31)
  expect(wobaOf(aggOf(rows.slice(0, 4)))).toBeCloseTo(0.88 / 4)
})

test('운 변동성 표와 볼카운트별 투구', () => {
  const rows = [row({ o: 'OUT', q: 'hard', bt: 'LD', x: [0.1, 0.5, 0.1, 0] }), row({ o: 'HR', x: [0.6, 0.2, 0.1, 0] }), row({ o: 'K' })]
  const t = luckRows(aggOf(rows)), by = Object.fromEntries(t.map(x => [x.label, x]))
  expect(by['홈런'].actual).toBe(1); expect(by['홈런'].expected).toBeCloseTo(0.7)
  expect(by['타율'].actual).toBeCloseTo(1 / 3); expect(by['wOBA'].expected).toBeGreaterThan(0)
  const c = byCount([row({ o: 'K', p: [[0, 12, 940, 2, 0], [0, 12, 940, 2, 3], [0, 12, 940, 3, 6]] })])
  expect(c.find(x => x.count === '0-0')).toMatchObject({ n: 1, whiff: 1 }); expect(c.map(x => x.count)).toEqual(['0-0', '1-0', '2-0'])
})

test('상대적 경쟁력: 리그 평균·같은 포지션 평균과 백분위', () => {
  const w = newWorld(1), me = w.me.playerId
  const mlb = Object.entries(w.clubs).filter(([k]) => k.endsWith(':MLB')).flatMap(([, ids]) => ids)
  let i = 0
  for (const id of mlb) {
    if (w.players[id].position === 'P') continue
    const s = (w.stats[id] ??= emptyStat()); s.bat.pa = 400; s.bat.ab = 360; s.bat.h = 80 + (i % 40); s.bat.hr = i % 20; s.bat.bb = 30; s.bat.k = 80 + (i % 30); i++
  }
  const s = (w.stats[me] ??= emptyStat()); s.bat.pa = 400; s.bat.ab = 360; s.bat.h = 140; s.bat.hr = 40; s.bat.bb = 60; s.bat.k = 60
  w.players[me].position === 'P' && (w.players[me].position = 'SS')
  const c = competitiveness(w)!
  expect(c.rows.map(r => r.label)).toContain('wOBA')
  const woba = c.rows.find(r => r.label === 'wOBA')!
  expect(woba.pctLeague).toBeGreaterThan(95); expect(woba.value).toBeGreaterThan(woba.league)
  const k = c.rows.find(r => r.label === '삼진%')!
  expect(k.pctLeague).toBeGreaterThan(90) // 삼진은 적을수록 좋다
  expect(c.rows.every(r => r.pctLeague >= 0 && r.pctLeague <= 100 && r.n > 10)).toBe(true)
})
