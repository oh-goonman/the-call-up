import { expect, test } from 'vitest'
import { stepDay } from '../../src/career/career'
import { ruleDecisions } from '../../src/career/decisions'
import { addRow, aggOf, emptyAgg, recordScout, rollScout, type ScoutRow } from '../../src/career/scout'
import { exitOf, gamesOf, groupBy, heatmap, heatValue, lineHead, lineOf, roleOf } from '../../src/career/scout-view'
import type { GameResult } from '../../src/sim/game'
import { newWorld } from './fixtures'

const row = (o: Partial<ScoutRow> & { o: string }): ScoutRow => ({ y: 2027, d: 10, lv: 'MLB', opp: 'NYY', park: 'NYY', home: 0, who: 'x', hand: 'R', inn: 3, outs: 1, risp: 0, on: 0, rbi: 0, p: [], ...o })

test('집계: 타율·출루율·장타율·wOBA·기대 지표와 강타 비율', () => {
  const a = emptyAgg()
  for (const r of [row({ o: '1B' }), row({ o: 'HR', rbi: 1 }), row({ o: 'OUT', q: 'hard', bt: 'LD', x: [0.1, 0.4, 0.1, 0] }), row({ o: 'BB' }), row({ o: 'K' })]) addRow(a, r)
  expect([a.pa, a.ab, a.h, a.tb, a.bb, a.k, a.hr, a.rbi]).toEqual([5, 4, 2, 5, 1, 1, 1, 1])
  const l = lineOf(a)
  expect(l[1]).toBe('.500'); expect(l[2]).toBe('.600'); expect(l[3]).toBe('1.250'); expect(l[10]).toBe('100%')
  expect(lineHead('bat')).toHaveLength(l.length); expect(lineHead('pit')).toHaveLength(l.length)
  expect(lineHead('pit').slice(1, 7)).toEqual(['피안타율', '피출루율', '피장타율', '허용 wOBA', '기대 피안타율', '기대 허용 wOBA'])
})

test('기록: 경기 결과의 타석·투구가 한 줄로 합쳐지고, 3시즌이 지나면 집계로 접힌다', () => {
  const w = newWorld(1), me = w.me.playerId
  const result = {
    paLog: [{ batterId: me, pitcherId: 'p1', o: '1B', bt: 'GB', q: 'weak', x: [0.01, 0.2, 0.05, 0.002], risp: true, on: 2, rbi: 1 }, { batterId: 'a', pitcherId: 'b', o: 'K', risp: false, on: 0, rbi: 0 }],
    pitchLog: [
      { pa: 1, inning: 4, outs: 1, b: 0, s: 0, target: 12, cell: 12, mph: 93.5, type: 'four', kind: 'B' }, { pa: 1, inning: 4, outs: 1, b: 1, s: 0, target: 12, cell: 6, mph: 84.2, type: 'slider', kind: 'X', res: '1B' },
    ],
  } as unknown as GameResult
  recordScout(w, result, { home: 'NYY', away: w.me.teamId, level: 'MLB' })
  const r = w.me.scout!.rows
  expect(r).toHaveLength(1) // 내가 안 나온 타석은 남기지 않는다
  expect(r[0]).toMatchObject({ opp: 'NYY', park: 'NYY', home: 0, who: 'p1', inn: 4, outs: 1, risp: 1, on: 2, o: '1B', q: 'weak', rbi: 1 })
  expect(r[0].p).toEqual([[0, 12, 935, 0, 0], [3, 6, 842, 4, 3]])
  w.year += 3; rollScout(w)
  expect(w.me.scout!.rows).toHaveLength(0); expect(w.me.scout!.old!['team:NYY'].pa).toBe(1)
  expect(groupBy(w, 'team')[0].agg.pa).toBe(1) // 오래된 집계도 팀별 표에 합쳐진다
  expect(groupBy(w, 'park')[0].agg.h).toBe(1)
})

test('물리 엔진 타구 기록: bl이 옮겨지고 복기에 실제 값이 보인다', () => {
  const w = newWorld(1), me = w.me.playerId
  const result = { paLog: [{ batterId: me, pitcherId: 'p1', o: 'HR', bt: 'FB', q: 'barrel', z: 'LF', dr: 'pull', risp: false, on: 0, rbi: 1, bl: [104.2, 29.5, 21.3, 412] }, { batterId: me, pitcherId: 'p1', o: 'OUT', bt: 'GB', q: 'weak', z: 'SS', dr: 'center', risp: false, on: 0, rbi: 0, bl: [71.5, -14.2, 33.4, 0] }], pitchLog: [] } as unknown as GameResult
  recordScout(w, result, { home: 'NYY', away: w.me.teamId, level: 'MLB' })
  const r = w.me.scout!.rows
  expect(r[0].bl).toEqual([104.2, 29.5, 21.3, 412])
  expect(exitOf(r[0], 0)).toBe('104.2 mph · 29.5° · 412 ft · 좌익수')
  expect(exitOf(r[1], 1)).toBe('71.5 mph · -14.2° · 유격수')   // 땅볼은 비거리를 적지 않는다
})

test('히트맵·구종 표·복기', () => {
  const rows = [
    row({ o: '1B', p: [[0, 12, 940, 0, 0], [3, 6, 840, 4, 3]] }), row({ o: 'K', p: [[3, 20, 830, 2, 0], [3, 20, 835, 2, 3], [3, 21, 830, 2, 6]] }),
    ...Array.from({ length: 6 }, () => row({ o: 'OUT', p: [[0, 12, 940, 4, 0]] })),
  ]
  const hm = heatmap(rows)
  expect(hm.total).toBe(11); expect(hm.cells[12].n).toBe(7); expect(hm.cells[20].wh).toBe(2)
  expect(heatValue(hm.cells[12], 'n', hm.total)).toBeCloseTo(7 / 11); expect(heatValue(hm.cells[20], 'whiff', hm.total)).toBeNull() // 표본 5 미만
  expect(heatValue(hm.cells[12], 'hit', hm.total)).toBe(0) // 안타는 슬라이더(칸 6)에서
  expect(gamesOf(rows)).toHaveLength(1)
  expect(gamesOf(rows, 'pit')[0].label).toContain('상대 타자 8명')
  expect(exitOf(row({ o: 'OUT', q: 'barrel', bt: 'FB' }), 0)).toMatch(/^\d+ mph · [\d.]+°$/)
  expect(aggOf(rows).pa).toBe(8)
})

test('경기를 치르면 내 선수의 타석이 분석 기록에 쌓인다', async () => {
  const w = newWorld(1)
  for (let i = 0; i < 12; i++) await stepDay(w, { kind: 'rest' }, ruleDecisions, { fast: true })
  const rows = w.me.scout?.rows ?? []
  expect(roleOf(w)).toBe('bat')
  expect(rows.length).toBeGreaterThan(5)
  expect(rows.every(r => r.p.length > 0 && r.opp !== w.me.teamId)).toBe(true)
  expect(rows.some(r => r.x)).toBe(true)
}, 120000)
