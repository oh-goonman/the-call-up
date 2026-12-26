import { expect, test } from 'vitest'
import { MAX_POSITIONS, togglePosition } from '../../src/ui/field-picker'

test('야구장에서 포지션 고르기: 처음 고른 자리가 주 포지션, 최대 셋, 투수는 혼자, 지명타자는 주 포지션으로', () => {
  expect(togglePosition(['SS'], '2B')).toEqual(['SS', '2B'])
  expect(togglePosition(['SS', '2B'], 'CF')).toEqual(['SS', '2B', 'CF'])
  expect(togglePosition(['SS', '2B', 'CF'], 'LF')).toEqual(['SS', '2B', 'CF'])   // 꽉 찼다
  expect(MAX_POSITIONS).toBe(3)
  expect(togglePosition(['SS', '2B'], 'SS')).toEqual(['2B'])                    // 주 포지션을 빼면 다음이 주
  expect(togglePosition([], 'SS')).toEqual(['SS'])                              // 처음에는 빈 선택
  expect(togglePosition([], 'P')).toEqual(['P'])
  expect(togglePosition(['SS'], 'SS')).toEqual([])                              // 모두 빼면 다시 빈 선택
  expect(togglePosition(['SS', '2B'], 'P')).toEqual(['P'])                      // 투수는 혼자
  expect(togglePosition(['P'], 'CF')).toEqual(['CF'])                           // 투수에서 야수로
  expect(togglePosition(['1B', 'LF'], 'DH')).toEqual(['DH', '1B', 'LF'])        // 지명타자가 주 포지션
  expect(togglePosition(['1B', 'LF', 'RF'], 'DH')).toEqual(['DH', '1B', 'LF'])
})
