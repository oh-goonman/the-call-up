import { expect, test } from 'vitest'
import { blocks, competitiveness, consistency, filterRows, luckRows, perGame, rolling, segments, wobaOf } from '../../src/career/report'
import { aggOf, recordScout, type ScoutRow } from '../../src/career/scout'
import { groupBy } from '../../src/career/scout-view'
import { emptyStat } from '../../src/career/world'
import type { GameResult } from '../../src/sim/game'
import { newWorld, pitcherInput } from './fixtures'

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
  const c = consistency(games, 2, rows)
  expect(c.n).toBe(31); expect(c.sd).toBeGreaterThan(0.2); expect(c.bins.reduce((a, b) => a + b.n, 0)).toBe(31)
  expect(c.ratio).toBeGreaterThan(1.15) // 호조·부진 구간이 있어 운으로 생기는 편차보다 크다
  expect(c.label).toMatch(/기복/)
  // 같은 확률로 흩어진 경기는 운으로 생기는 편차 수준
  const flat: ScoutRow[] = []
  for (let d = 0; d < 60; d++) for (let i = 0; i < 4; i++) flat.push(row({ d, opp: `T${d}`, o: (d * 4 + i) % 4 === 0 ? '1B' : 'OUT' }))
  expect(consistency(perGame(flat), 2, flat).ratio).toBeLessThan(0.85) // 일부러 고르게 만든 기록은 오히려 꾸준하다
  expect(consistency(games).label).toBe('표본 부족') // 기록(rows) 없이 부르면 판정하지 않는다
  expect(rolling(games, 5, 'xw')[10].woba).toBeCloseTo(rolling(games, 5)[10].woba) // 기대 값이 없는 기록(볼넷·삼진 등)은 실제와 같다
  const bl = blocks(games, 15)
  expect(bl.map(b => b.games)).toEqual([15, 15, 1]); expect(bl[0].pa).toBe(60); expect(bl[0].woba).toBeCloseTo(0.22)
  expect(wobaOf(aggOf(rows.slice(0, 4)))).toBeCloseTo(0.88 / 4)
})

test('운 변동성 표', () => {
  const rows = [row({ o: 'OUT', q: 'hard', bt: 'LD', x: [0.1, 0.5, 0.1, 0] }), row({ o: 'HR', x: [0.6, 0.2, 0.1, 0] }), row({ o: 'K' })]
  const t = luckRows(aggOf(rows)), by = Object.fromEntries(t.map(x => [x.label, x]))
  expect(by['홈런'].actual).toBe(1); expect(by['홈런'].expected).toBeCloseTo(0.7)
  expect(by['타율'].actual).toBeCloseTo(1 / 3); expect(by['wOBA'].expected).toBeGreaterThan(0)
  const pitcher = luckRows(aggOf(rows), 'pit')
  expect(pitcher.map(x => x.label)).toEqual(['피안타율', '피장타율', '허용 wOBA', '인플레이 피안타율(BABIP)', '피홈런'])
  expect(pitcher[0].actual).toBe(by['타율'].actual)
})

test('상대적 경쟁력: 리그 평균·같은 포지션 평균과 백분위', () => {
  const w = newWorld(1), me = w.me.playerId
  const sameLevel = Object.entries(w.clubs).filter(([k]) => k.endsWith(':' + w.me.level)).flatMap(([, ids]) => ids)
  let i = 0
  for (const id of sameLevel) {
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

test('투수 경쟁력은 현재 레벨의 피안타율만 비교한다', () => {
  const w = newWorld(1, pitcherInput), me = w.me.playerId, level = w.me.level
  for (const ids of Object.entries(w.clubs).filter(([k]) => k.endsWith(':' + level)).map(([, ids]) => ids)) for (const id of ids) {
    if (w.players[id].position !== 'P') continue
    const s = w.stats[id] = emptyStat()
    s.g = 20; s.pitch.bf = 120; s.pitch.outs = 90; s.pitch.h = 30
  }
  const s = w.stats[me] = emptyStat()
  s.g = 30; s.pitch.bf = 210; s.pitch.outs = 160; s.pitch.h = 92
  w.played = { [me]: level }
  w.left = { [me]: { MLB: { ...emptyStat(), g: 10, pitch: { ...emptyStat().pitch, bf: 90, outs: 70, h: 80 } } } }
  const row = competitiveness(w)!.rows.find(r => r.label === '피안타율')!
  expect(row.value).toBeCloseTo(12 / 120)
  expect(row.league).toBeGreaterThan(row.value)
  expect(row.pctLeague).toBeGreaterThan(80)
})

test('투구 단위 지표: 스윙·컨택·헛스윙, 구종·구속 구간별 표, 타구 유형·방향', async () => {
  const { pitchSummary, pitchGroups, shapes } = await import('../../src/career/report')
  // 투구: [구종, 칸, 구속×10, 결과(0 볼·1 루킹·2 헛스윙·3 파울·4 인플레이·5 사구), 카운트]
  const rows = [
    row({ o: '1B', bt: 'GB', q: 'hard', dr: 'pull', p: [[0, 12, 950, 0, 0], [3, 6, 840, 2, 1], [3, 6, 850, 4, 4]] }),
    row({ o: 'K', p: [[3, 20, 830, 2, 0], [3, 20, 835, 3, 3], [0, 12, 960, 1, 4]] }),
  ]
  const s = pitchSummary(rows)
  expect(s.pitches).toBe(6); expect(s.swing).toBeCloseTo(4 / 6); expect(s.whiff).toBeCloseTo(2 / 4); expect(s.contact).toBeCloseTo(2 / 4); expect(s.strike).toBeCloseTo(5 / 6)
  const g = pitchGroups(rows, 'type', t => `구종${t}`)
  expect(g.map(x => x.label)).toEqual(['구종3', '구종0']); expect(g[0].n).toBe(4); expect(g[0].bip).toBe(1); expect(g[0].hit).toBe(1)
  expect(pitchGroups(rows, 'speed', t => `${t}`).map(x => x.label)).toEqual(['80~85', '85~90', '95 이상']) // 구속 구간은 느린 쪽부터(투구가 있는 구간만)
  expect(pitchGroups(rows, 'type', t => `구종${t}`, [0]).map(x => x.label)).toEqual(['구종0'])
  // 구종가치: 공마다 볼카운트 변화, 타석을 끝낸 공은 결과(1-1에서 맞은 단타는 −0.475)
  const { rowPitchValue } = await import('../../src/career/report')
  expect(rowPitchValue(rows[0], 2)).toBeCloseTo(-0.015 - 0.46, 6)
  expect(rowPitchValue(rows[0], 0)).toBeLessThan(0) // 초구 볼
  expect(g.reduce((a, x) => a + x.rv, 0)).toBeCloseTo(rows.flatMap(r => r.p.map((_, i) => rowPitchValue(r, i))).reduce((a, x) => a + x, 0), 6)
  const sh = shapes(rows)
  expect(sh.n).toBe(1); expect(sh.type.GB).toBe(1); expect(sh.dir.pull).toBe(1); expect(sh.hard).toBe(1)
})

test('비교 줄과 수비·주루 줄', async () => {
  const { baselineLine, fieldingRows, runningRow } = await import('../../src/career/report')
  const w = newWorld(1), me = w.me.playerId
  const sameLevel = Object.entries(w.clubs).filter(([k]) => k.endsWith(':' + w.me.level)).flatMap(([, ids]) => ids).filter(id => w.players[id].position !== 'P')
  for (const id of sameLevel) { const s = (w.stats[id] ??= emptyStat()); s.bat.pa = 100; s.bat.ab = 90; s.bat.h = 25; s.bat.hr = 3; s.bat.bb = 8; s.bat.k = 20 }
  const league = baselineLine(w, 'league')!
  expect(league[1]).toBe('.278'); expect(league[7]).toBe('20%'); expect(baselineLine(w, 'team')![0]).toMatch(/명$/)
  const st = (w.stats[me] ??= emptyStat())
  st.fld = { SS: { opp: 50, out: 40, e: 2, xo: 38.4, po: 20, a: 30 } }; st.bat.sb = 3; st.bat.cs = 1; st.bat.xbo = 10; st.bat.xb = 4
  expect(fieldingRows(w)[0].slice(0, 4)).toEqual(['유격수', 50, 40, '80%']); expect(runningRow(w)).toEqual([3, 1, '75%', 10, 4, '40%', 0])
})
