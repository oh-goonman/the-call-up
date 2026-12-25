import type { PitchRating, PitcherStyles, Player } from './types'
import type { Rng } from './rng'
import { fitWeight, type ArmSlot } from './arm-slot'

/** 구종 9개. 패스트볼·브레이킹·오프스피드 세 계열 */
export type PitchType = 'four' | 'two' | 'cutter' | 'slider' | 'curve' | 'sweeper' | 'change' | 'splitter' | 'fork'
export type PitchFamily = 'fastball' | 'breaking' | 'offspeed'
export type Repertoire = Partial<Record<PitchType, number>>   // 구종 → 숙련도 0~100

export const PITCH_TYPES: PitchType[] = ['four', 'two', 'cutter', 'slider', 'curve', 'sweeper', 'change', 'splitter', 'fork']

type PitchTypeInfo = {
  nameKo: string; family: PitchFamily
  /** 구종 위력을 만드는 능력치 배합(합 1) */
  mix: Partial<Record<PitchRating, number>>
  /** 포심 대비 표시 구속 차이(mph) */
  mph: number
}

export const PITCH_INFO: Record<PitchType, PitchTypeInfo> = {
  four:     { nameKo: '포심 패스트볼', family: 'fastball', mix: { velocity: 0.6, stuff: 0.4 }, mph: 0 },
  two:      { nameKo: '투심 패스트볼', family: 'fastball', mix: { movement: 0.5, velocity: 0.3, stuff: 0.2 }, mph: -1.5 },
  cutter:   { nameKo: '커터', family: 'fastball', mix: { stuff: 0.4, movement: 0.3, velocity: 0.3 }, mph: -4 },
  slider:   { nameKo: '슬라이더', family: 'breaking', mix: { stuff: 0.5, movement: 0.5 }, mph: -7 },
  curve:    { nameKo: '커브', family: 'breaking', mix: { movement: 0.6, stuff: 0.4 }, mph: -13 },
  sweeper:  { nameKo: '스위퍼', family: 'breaking', mix: { movement: 0.7, stuff: 0.3 }, mph: -9 },
  change:   { nameKo: '체인지업', family: 'offspeed', mix: { movement: 0.5, stuff: 0.3, control: 0.2 }, mph: -9 },
  splitter: { nameKo: '스플리터', family: 'offspeed', mix: { movement: 0.6, stuff: 0.4 }, mph: -8 },
  fork:     { nameKo: '포크볼', family: 'offspeed', mix: { movement: 0.6, stuff: 0.4 }, mph: -8 },
}

export const FAMILY_KO: Record<PitchFamily, string> = { fastball: '패스트볼 계열', breaking: '브레이킹볼 계열', offspeed: '오프스피드 계열' }
const typesOf = (family: PitchFamily): PitchType[] => PITCH_TYPES.filter(t => PITCH_INFO[t].family === family)

/** 숙련도: 주무기 / 나머지 / 팔색조는 모두 같은 값. 능력치와 무관한 정해진 값이다 */
export const PROF = { main: 80, arsenal: 65, four: 75, fourMain: 85 } as const   // four: 포심은 어떤 5축에서도 높다. fourMain: 패스트볼 계열 5축에서 포심을 고르면 포심이 주무기(85)
/** 주무기 외 구종의 숙련도: 적게 고를수록 높다(주무기 외 구종이 1·2·3개일 때). 팔색조는 해당 없다. AI 선수도 같다(리그 평균 영향은 득점 약 −1%) */
export const OTHER_PROF: Record<number, number> = { 1: 60, 2: 50, 3: 40 }
export const otherProf = (others: number): number => OTHER_PROF[Math.min(3, Math.max(1, others))]

type S5 = NonNullable<PitcherStyles['s5']>
/** 5축이 정하는 구종 수 범위: [주무기 밖 추가 최소, 최대] (팔색조는 3+2~4 = 5~7개) */
export const REPERTOIRE_SIZE: Record<S5, [number, number]> = {
  fastball: [2, 4], breaking: [2, 4], offspeed: [2, 4], arsenal: [5, 7],
}
/** 주무기가 될 수 있는 계열(팔색조는 주무기 없음) */
export const MAIN_FAMILY: Record<S5, PitchFamily | null> = { fastball: 'fastball', breaking: 'breaking', offspeed: 'offspeed', arsenal: null }

/** 구종 구성이 5축 규칙에 맞는지. 맞으면 null, 아니면 이유 */
export function repertoireProblem(pitches: PitchType[], s5: S5): string | null {
  if (new Set(pitches).size !== pitches.length) return '같은 구종을 두 번 고를 수 없습니다'
  const [lo, hi] = REPERTOIRE_SIZE[s5]
  if (pitches.length < lo || pitches.length > hi) return `구종은 ${lo}~${hi}개여야 합니다`
  if (!pitches.some(t => PITCH_INFO[t].family === 'fastball')) return '패스트볼 계열 구종이 하나는 있어야 합니다'
  const main = MAIN_FAMILY[s5]
  if (main && !pitches.some(t => PITCH_INFO[t].family === main)) return `${FAMILY_KO[main]} 구종이 하나는 있어야 합니다`
  return null
}

/**
 * 고른 구종에 숙련도를 붙인다. 주무기는 80이고 첫 주무기 계열 구종이다. 패스트볼 계열 5축에서 포심을 골랐으면 포심이 주무기(85)다.
 * 포심은 주무기가 아니어도 75이고 "주무기 외 구종 수"에 세지 않는다(포심을 고른다고 다른 구종이 둔해지지 않는다). 팔색조의 나머지는 65.
 */
export function buildRepertoire(pitches: PitchType[], s5: S5): Repertoire {
  const main = MAIN_FAMILY[s5], out: Repertoire = {}
  const mainPitch = main ? (main === 'fastball' && pitches.includes('four') ? 'four' : pitches.find(t => PITCH_INFO[t].family === main)) : undefined
  const others = pitches.filter(t => t !== mainPitch && t !== 'four').length
  for (const t of pitches) out[t] = t === 'four' ? (t === mainPitch ? PROF.fourMain : PROF.four) : !main ? PROF.arsenal : t === mainPitch ? PROF.main : otherProf(others)
  return out
}

/** 5축별 기본 구성(생성 화면의 처음 값) */
export const DEFAULT_PITCHES: Record<S5, PitchType[]> = {
  fastball: ['four', 'slider', 'change'], breaking: ['four', 'slider', 'curve'], offspeed: ['four', 'change', 'splitter'],
  arsenal: ['four', 'two', 'slider', 'curve', 'change'],
}

/** AI 선수의 구종. 주무기 하나, 패스트볼 하나(주무기가 아니면), 나머지는 아무 구종. 투구폼에 맞는 구종을 더 자주 고른다 */
export function randomRepertoire(rng: Rng, s5: S5, slot: ArmSlot = 'three'): Repertoire {
  const main = MAIN_FAMILY[s5], [lo, hi] = REPERTOIRE_SIZE[s5]
  const n = lo + Math.floor(rng.next() * (hi - lo + 1))
  const take = (pool: PitchType[], have: PitchType[]) => {
    const rest = pool.filter(t => !have.includes(t)), w = rest.map(t => fitWeight(slot, t))
    let u = rng.next() * w.reduce((a, b) => a + b, 0), i = 0
    while (i < rest.length - 1 && u >= w[i]) { u -= w[i]; i++ }
    return rest[i]
  }
  const picked: PitchType[] = []
  if (main) picked.push(take(typesOf(main), picked))
  if (!picked.some(t => PITCH_INFO[t].family === 'fastball')) picked.push(take(typesOf('fastball'), picked))
  if (!main) while (picked.filter(t => PITCH_INFO[t].family === 'fastball').length < 1) picked.push(take(typesOf('fastball'), picked))
  while (picked.length < n) picked.push(take(PITCH_TYPES, picked))
  return buildRepertoire(picked, s5)
}

/** 선수의 구종 목록. 없으면(예전 저장·직접 만든 선수) 5축의 기본 구성 */
export function repertoireOf(p: Pick<Player, 'repertoire' | 'pitchStyles'>): Repertoire {
  if (p.repertoire) return p.repertoire
  return buildRepertoire(DEFAULT_PITCHES[p.pitchStyles?.s5 ?? 'fastball'], p.pitchStyles?.s5 ?? 'fastball')
}

/** 구종별 부상 배수(던질수록 몸에 무리): 브레이킹볼 1.15, 스플리터·포크 1.1. 숙련도로 가중한 평균 */
export const INJURY: Partial<Record<PitchType, number>> = { slider: 1.15, curve: 1.15, sweeper: 1.15, splitter: 1.1, fork: 1.1 }
export function injuryMult(p: Pick<Player, 'repertoire' | 'pitchStyles'>): number {
  const r = repertoireOf(p); let w = 0, v = 0
  for (const t of Object.keys(r) as PitchType[]) { w += r[t]!; v += r[t]! * (INJURY[t] ?? 1) }
  return w ? v / w : 1
}

