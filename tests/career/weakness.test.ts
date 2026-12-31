import { expect, test } from 'vitest'
import { PITCH_TYPES } from '../../src/sim/repertoire'
import { KIND, type ScoutRow } from '../../src/career/scout'
import { chooseFocus, focusReport, weaknesses } from '../../src/career/weakness'
import type { World } from '../../src/career/world'

const FOUR = PITCH_TYPES.indexOf('four')
// 타석마다 존 밖 공 2개(모두 스윙 또는 모두 지켜봄)와 강한 타구 하나
const rows = (y: number, chase: boolean): ScoutRow[] => Array.from({ length: 200 }, (_, i) => ({
  y, d: i, lv: 'MLB', o: 'OUT', bt: 'LD', q: 'hard',
  p: [0, 1].map(() => [FOUR, 0, 930, KIND.indexOf(chase ? 'F' : 'B'), 0]),
}) as never)
const world = (list: ScoutRow[]) => ({ year: 1, phase: 'offseason', me: { playerId: 'me', scout: { rows: list } }, players: { me: { position: 'CF', bat: {}, pitch: null } } }) as never as World

test('기록이 적으면 분석하지 않고, 리그 평균보다 뚜렷이 나쁜 지표를 과제로 고른다', () => {
  expect(weaknesses(world(rows(1, true).slice(0, 100)))).toBeNull()
  const w = world(rows(1, true))
  expect(weaknesses(w)!.map(x => [x.key, x.rating])).toEqual([['eye', 'eye']])
  expect([chooseFocus(w, 'eye'), chooseFocus(w, 'eye'), w.me.focus?.rating]).toEqual([true, false, 'eye'])
})

test('다음 비시즌에 지난 과제 지표를 작년과 견준다', () => {
  const w = world([...rows(1, true), ...rows(2, false)])
  chooseFocus(w, 'eye')
  w.year = 2
  expect(focusReport(w)).toBe("지난겨울 과제 '나쁜 공에 손이 나감': 존 밖 공 스윙 100% → 0%")
})
