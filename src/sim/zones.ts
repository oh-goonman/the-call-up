import { clamp } from '../util'
import type { Rng } from './rng'
import type { BattedBallType, FieldPosition } from './types'

/**
 * 타구 착지 구역. 야수 한 명의 정면이 아니라 3유간·센터라인·1-2간·좌중간·우중간 같은 갭과 선상이 있다.
 * 방향(당겨침·가운데·밀어침)은 타자의 당겨치기 성향과 투구 위치(몸쪽이면 당기고 바깥쪽이면 민다)가 정하고,
 * 구역은 방향과 타구 종류가 정한다. 구역마다 안타·장타 확률이 달라지지만 리그 평균은 그대로 맞춘다(아래 정규화).
 */
export const ZONES = ['L3', '3B', 'G36', 'SS', 'GM', '2B', 'G12', '1B', 'L1', 'C', 'LFL', 'LF', 'LC', 'CF', 'RC', 'RF', 'RFL'] as const
export type Zone = (typeof ZONES)[number]
export type Dir = 'pull' | 'center' | 'oppo'
const DIRS: Dir[] = ['pull', 'center', 'oppo']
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
const GAPS = new Set<Zone>(['G36', 'GM', 'G12', 'LC', 'RC'])
export const isGap = (z: Zone): boolean => GAPS.has(z)
/** 구역을 맡는 야수(갭은 두 명 가운데 한 명이 가까운 쪽) */
export const ZONE_FIELDERS: Record<Zone, FieldPosition[]> = {
  L3: ['3B'], '3B': ['3B'], G36: ['3B', 'SS'], SS: ['SS'], GM: ['SS', '2B'], '2B': ['2B'], G12: ['2B', '1B'], '1B': ['1B'], L1: ['1B'], C: ['C'],
  LFL: ['LF'], LF: ['LF'], LC: ['LF', 'CF'], CF: ['CF'], RC: ['CF', 'RF'], RF: ['RF'], RFL: ['RF'],
}
const MIRROR: Record<Zone, Zone> = {
  L3: 'L1', '3B': '1B', G36: 'G12', SS: '2B', GM: 'GM', '2B': 'SS', G12: 'G36', '1B': '3B', L1: 'L3', C: 'C', LFL: 'RFL', LF: 'RF', LC: 'RC', CF: 'CF', RC: 'LC', RF: 'LF', RFL: 'LFL',
}
export const mirror = (z: Zone): Zone => MIRROR[z]

type W = Partial<Record<Zone, number>>
/** 우타자 기준 구역 가중치(좌타자는 거울). 합이 1일 필요는 없다 */
const WEIGHTS: Record<Exclude<BattedBallType, 'PU'>, Record<Dir, W>> = {
  GB: {
    pull: { L3: 0.03, '3B': 0.27, G36: 0.22, SS: 0.38, GM: 0.08, '2B': 0.01, '1B': 0.01 },
    center: { L3: 0.01, '3B': 0.07, G36: 0.08, SS: 0.24, GM: 0.2, '2B': 0.24, G12: 0.08, '1B': 0.07, L1: 0.01 },
    oppo: { '3B': 0.01, G36: 0.01, SS: 0.03, GM: 0.06, '2B': 0.33, G12: 0.22, '1B': 0.28, L1: 0.06 },
  },
  LD: {
    pull: { L3: 0.06, '3B': 0.07, G36: 0.09, SS: 0.06, GM: 0.02, '2B': 0.01, '1B': 0.01, LFL: 0.07, LF: 0.28, LC: 0.22, CF: 0.1, RF: 0.01 },
    center: { '3B': 0.02, SS: 0.08, GM: 0.1, '2B': 0.08, G12: 0.03, '1B': 0.02, LF: 0.04, LC: 0.13, CF: 0.3, RC: 0.13, RF: 0.04 },
    oppo: { '3B': 0.01, SS: 0.02, GM: 0.01, '2B': 0.07, G12: 0.09, '1B': 0.06, L1: 0.06, CF: 0.1, RC: 0.22, RF: 0.28, RFL: 0.07, LF: 0.01 },
  },
  FB: {
    pull: { LFL: 0.08, LF: 0.48, LC: 0.24, CF: 0.13, RF: 0.01 },
    center: { LF: 0.14, LC: 0.14, CF: 0.44, RC: 0.14, RF: 0.14 },
    oppo: { RFL: 0.08, RF: 0.48, RC: 0.24, CF: 0.13, LF: 0.01 },
  },
}
/** 뜬 타구(팝업)는 방향과 상관없이 야수 정면에 뜬다 */
const POPUP: W = { '3B': 0.17, SS: 0.17, '2B': 0.17, '1B': 0.17, C: 0.17, LF: 0.05, CF: 0.05, RF: 0.05 }
const weightsOf = (t: BattedBallType, d: Dir): W => (t === 'PU' ? POPUP : WEIGHTS[t][d])

/** 구역 성격별 상대 보정(정규화 전): 안타 확률, 안타 가운데 장타 확률 */
const RAW: Record<BattedBallType, Record<Kind, [hit: number, xbh: number, triple?: number]>> = {
  GB: { in: [0.78, 0.7], ifgap: [1.7, 0.9], ifline: [1.3, 1.8], of: [1, 1], ofgap: [1, 1], ofline: [1, 1] },
  LD: { in: [0.7, 0.7], ifgap: [1.55, 0.9], ifline: [1.35, 1.8], of: [0.85, 0.85, 0.6], ofgap: [1.45, 1.35, 1.6], ofline: [1.3, 1.7, 1.5] },
  FB: { in: [0.4, 0.7], ifgap: [1, 1], ifline: [1, 1], of: [0.85, 0.85, 0.6], ofgap: [1.55, 1.35, 1.6], ofline: [1.35, 1.7, 1.5] },
  PU: { in: [1, 1], ifgap: [1, 1], ifline: [1, 1], of: [1, 1], ofgap: [1, 1], ofline: [1, 1] },
}

/** 방향 비율의 평균 모양(정규화에 쓴다): 당겨침은 타자의 성향, 나머지는 가운데 58%·밀어침 42% */
const MEAN_PULL = 0.4
const dirMix = (pull: number, oppoShare = 0.42): Record<Dir, number> => ({ pull, center: (1 - pull) * (1 - oppoShare), oppo: (1 - pull) * oppoShare })

/** 정규화에 쓰는 리그 보정(정규화 뒤에도 남는 평균 오차를 시즌 측정으로 맞춘 값) */
const HIT_FIX = 1.008, TRI_FIX = 1.08
/** 타구 종류별로 평균 안타 확률, 안타 가운데 장타 확률, 장타 가운데 3루타 확률이 1이 되도록 한 구역 보정 */
const NORM: Record<BattedBallType, { hit: number; xbh: number; tri: number }> = (() => {
  const out = {} as Record<BattedBallType, { hit: number; xbh: number; tri: number }>
  const mix = dirMix(MEAN_PULL)
  for (const t of ['GB', 'LD', 'FB', 'PU'] as const) {
    let wsum = 0, hsum = 0, xsum = 0, tsum = 0
    for (const d of DIRS) {
      const w = weightsOf(t, d), tot = Object.values(w).reduce((a, v) => a + v, 0)
      for (const [z, v] of Object.entries(w) as [Zone, number][]) {
        const [mh, mx, mt = 1] = RAW[t][KIND_OF[z]], p = mix[d] * v / tot
        wsum += p; hsum += p * mh; xsum += p * mh * mx; tsum += p * mh * mx * mt
      }
    }
    out[t] = { hit: hsum / wsum, xbh: xsum / hsum, tri: tsum / xsum }
  }
  return out
})()

/** 그 구역의 안타·장타·3루타 확률 배수(평균 1) */
export function zoneMods(t: BattedBallType, z: Zone): { hit: number; xbh: number; tri: number } {
  const [mh, mx, mt = 1] = RAW[t][KIND_OF[z]]
  return { hit: (mh / NORM[t].hit) * (t === 'PU' ? 1 : HIT_FIX), xbh: mx / NORM[t].xbh, tri: (mt / NORM[t].tri) * (t === 'LD' || t === 'FB' ? TRI_FIX : 1) }
}

/** 방향: 당겨치는 성향에, 몸쪽 공(lat +1)이면 당기고 바깥쪽 공(−1)이면 민다 */
export function pickDir(pull: number, lat: number, rng: Rng): Dir {
  const p = clamp(pull + 0.12 * lat, 0.05, 0.85), mix = dirMix(p, clamp(0.42 - 0.2 * lat, 0.1, 0.8)), u = rng.next()
  return u < mix.pull ? 'pull' : u < mix.pull + mix.center ? 'center' : 'oppo'
}

/** 구역: 방향과 타구 종류로 가중 추첨한다. 컨택이 높은 타자는 갭으로 보내는 비율이 조금 높다. 좌타자는 거울 */
// 가중치 표마다 구역·값·갭 여부를 배열로 한 번만 풀어 둔다(타구마다 부르는 함수)
const UNPACKED = new WeakMap<W, { zs: Zone[]; vs: number[]; gap: boolean[] }>()
function unpack(w: W) {
  let u = UNPACKED.get(w)
  if (!u) { const e = Object.entries(w) as [Zone, number][]; UNPACKED.set(w, u = { zs: e.map(x => x[0]), vs: e.map(x => x[1]), gap: e.map(x => isGap(x[0])) }) }
  return u
}
export function pickZone(t: BattedBallType, dir: Dir, left: boolean, contact: number, rng: Rng): Zone {
  const { zs, vs, gap } = unpack(weightsOf(t, dir)), gapBoost = 1 + 0.006 * (contact - 50), n = zs.length
  let tot = 0
  for (let i = 0; i < n; i++) tot += gap[i] ? vs[i] * gapBoost : vs[i]
  let x = rng.next() * tot, pickZ = zs[n - 1]
  for (let i = 0; i < n; i++) if ((x -= gap[i] ? vs[i] * gapBoost : vs[i]) < 0) { pickZ = zs[i]; break }
  return t === 'PU' || !left ? pickZ : mirror(pickZ)
}

/** 홈런이 넘어간 구역: 뜬공 구역 가운데 외야 */
export const homerZone = (dir: Dir, left: boolean, rng: Rng): Zone => pickZone('FB', dir, left, 50, rng)

/** 구역을 맡는 야수. 갭은 두 야수 가운데 하나 */
export function fielderAt(z: Zone, rng: Rng): FieldPosition {
  const list = ZONE_FIELDERS[z]
  return list.length === 1 ? list[0] : list[rng.next() < 0.5 ? 0 : 1]
}
