import { playText } from '../../src/career/scout-view'
import { KIND, type ScoutRow } from '../../src/career/scout'
import { createRng } from '../../src/sim/rng'
import { simulateGame } from '../../src/sim/game'
import { indoor, makeSide } from '../sim/fixtures'

const row = (o: Partial<ScoutRow> & { last?: 'B' | 'C' | 'S' | 'F' | 'X' | 'H' }): ScoutRow => ({
  y: 2027, d: 1, lv: 'MLB', opp: 'NYY', park: 'NYY', home: 1, who: 'x', hand: 'R', inn: 1, outs: 0, risp: 0, on: 0, o: 'OUT', rbi: 0,
  p: [[0, 12, 900, KIND.indexOf(o.last ?? 'X'), 0]], ...o,
})

test('삼진은 마지막 투구에 따라 루킹·헛스윙으로 나뉜다', () => {
  expect(playText(row({ o: 'K', last: 'C' }))).toBe('루킹 삼진')
  expect(playText(row({ o: 'K', last: 'S' }))).toBe('헛스윙 삼진')
  expect(playText(row({ o: 'K', last: 'F' }))).toBe('삼진')
})
test('아웃은 처리한 야수와 타구 종류로, 실책·병살·희생플라이는 따로 나온다', () => {
  expect(playText(row({ bt: 'GB', fp: '2B', z: '2B' }))).toBe('2루수 땅볼 아웃')
  expect(playText(row({ bt: 'FB', fp: 'LF', z: 'LC' }))).toBe('좌익수 뜬공 아웃')
  expect(playText(row({ bt: 'LD', z: 'SS' }))).toBe('유격수 라인드라이브 아웃')   // 예전 기록: 정면 구역에서 야수를 안다
  expect(playText(row({ bt: 'FB', z: 'LC' }))).toBe('좌중간 뜬공 아웃')            // 예전 기록의 갭 구역은 구역 이름
  expect(playText(row({ bt: 'PU', fp: 'C', z: 'C' }))).toBe('포수 팝업 아웃')
  expect(playText(row({ bt: 'GB', fp: 'SS', z: 'SS', fx: 'E' }))).toBe('유격수 땅볼 실책 출루')
  expect(playText(row({ bt: 'GB', fp: 'SS', z: 'SS', fx: 'DP' }))).toBe('유격수 땅볼 병살타')
  expect(playText(row({ bt: 'FB', fp: 'CF', z: 'CF', fx: 'SF', rbi: 1 }))).toBe('중견수 희생플라이')
})
test('안타는 구역과 루타로, 홈런은 담장 방향으로 나온다', () => {
  expect(playText(row({ o: '1B', z: 'LC' }))).toBe('좌중간 1루타')
  expect(playText(row({ o: '2B', z: 'RC' }))).toBe('우중간 2루타')
  expect(playText(row({ o: '1B', z: 'SS' }))).toBe('유격수 쪽 1루타')
  expect(playText(row({ o: '3B', z: 'RFL' }))).toBe('우익 선상 3루타')
  expect(playText(row({ o: '1B' }))).toBe('1루타')
  expect(playText(row({ o: 'HR', dr: 'pull', z: 'LF' }), 'R')).toBe('좌월 홈런')   // 우타자가 당기면 좌측
  expect(playText(row({ o: 'HR', dr: 'pull' }), 'L')).toBe('우월 홈런')            // 좌타자가 당기면 우측
  expect(playText(row({ o: 'HR', dr: 'oppo' }), 'R')).toBe('우월 홈런')
  expect(playText(row({ o: 'HR', dr: 'oppo' }), 'L')).toBe('좌월 홈런')
  expect(playText(row({ o: 'HR', dr: 'center' }))).toBe('중월 홈런')
  expect(playText(row({ o: 'BB' }))).toBe('볼넷'); expect(playText(row({ o: 'HBP' }))).toBe('몸에 맞는 공')
})
test('경기 기록: 인플레이 타석에는 처리한 야수가 있고, 실책·병살·희생플라이 사정이 맞는 타구 종류에만 붙는다', () => {
  const r = createRng(21)
  let ins = 0, e = 0, dp = 0, sf = 0
  for (let i = 0; i < 60; i++) {
    const home = makeSide(r, 'LAD'), away = makeSide(r, 'SF')
    const g = simulateGame({ home, away, weather: indoor, postseason: false, engine: 'pitch', pitchLogFor: home.lineup[2].player.id }, r)
    for (const x of g.paLog ?? []) {
      if (x.bt && x.o !== 'HR') { ins++; expect(x.fp).toBeTruthy() } else expect(x.fp).toBeUndefined()
      if (x.fx === 'DP') { dp++; expect(x.bt).toBe('GB') }
      if (x.fx === 'SF') { sf++; expect(x.bt).toBe('FB'); expect(x.o).toBe('OUT') }
      if (x.fx === 'E') { e++; expect(x.o).toBe('OUT') }
      expect(x.o).not.toBe('E')
    }
  }
  expect(ins).toBeGreaterThan(100); expect(e + dp + sf).toBeGreaterThan(0)
})
