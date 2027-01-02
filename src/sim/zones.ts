import type { Rng } from './rng'
import type { FieldPosition } from './types'

/**
 * 타구 착지 구역. 야수 한 명의 정면이 아니라 3유간·센터라인·1-2간·좌중간·우중간 같은 갭과 선상이 있다.
 * 타구가 어느 구역에 가는지, 안타·장타가 되는지는 타구의 물리가 정한다(physics/play.ts).
 */
export const ZONES = ['L3', '3B', 'G36', 'SS', 'GM', '2B', 'G12', '1B', 'L1', 'C', 'LFL', 'LF', 'LC', 'CF', 'RC', 'RF', 'RFL'] as const
export type Zone = (typeof ZONES)[number]
export type Dir = 'pull' | 'center' | 'oppo'
export const ZONE_KO: Record<Zone, string> = {
  L3: '3루 선상', '3B': '3루수', G36: '3유간', SS: '유격수', GM: '센터라인', '2B': '2루수', G12: '1-2간', '1B': '1루수', L1: '1루 선상', C: '포수 앞',
  LFL: '좌익 선상', LF: '좌익수', LC: '좌중간', CF: '중견수', RC: '우중간', RF: '우익수', RFL: '우익 선상',
}
export const DIR_KO: Record<Dir, string> = { pull: '당겨침', center: '가운데', oppo: '밀어침' }

/** 구역의 성격: in 야수 정면(내야), ifgap 내야 갭, ifline 내야 선상, of 야수 정면(외야), ofgap 외야 갭, ofline 외야 선상 */
type Kind = 'in' | 'ifgap' | 'ifline' | 'of' | 'ofgap' | 'ofline'
export const KIND_OF: Record<Zone, Kind> = {
  L3: 'ifline', '3B': 'in', G36: 'ifgap', SS: 'in', GM: 'ifgap', '2B': 'in', G12: 'ifgap', '1B': 'in', L1: 'ifline', C: 'in',
  LFL: 'ofline', LF: 'of', LC: 'ofgap', CF: 'of', RC: 'ofgap', RF: 'of', RFL: 'ofline',
}
/** 구역을 맡는 야수(갭은 두 명 가운데 한 명이 가까운 쪽) */
export const ZONE_FIELDERS: Record<Zone, FieldPosition[]> = {
  L3: ['3B'], '3B': ['3B'], G36: ['3B', 'SS'], SS: ['SS'], GM: ['SS', '2B'], '2B': ['2B'], G12: ['2B', '1B'], '1B': ['1B'], L1: ['1B'], C: ['C'],
  LFL: ['LF'], LF: ['LF'], LC: ['LF', 'CF'], CF: ['CF'], RC: ['CF', 'RF'], RF: ['RF'], RFL: ['RF'],
}
/** 구역을 맡는 야수. 갭은 두 야수 가운데 하나 */
export function fielderAt(z: Zone, rng: Rng): FieldPosition {
  const list = ZONE_FIELDERS[z]
  return list.length === 1 ? list[0] : list[rng.next() < 0.5 ? 0 : 1]
}
