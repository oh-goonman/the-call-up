import { RATING_KO } from './injury-scar'
import type { Rating } from './world'
import type { HurtEvent } from '../sim/game'
import { INJURY, PITCH_INFO, PITCH_TYPES, repertoireOf, type PitchType } from '../sim/repertoire'
import type { Player } from '../sim/types'
import type { BattingLine } from '../sim/game'
import type { MyAction } from './world'

/** 부상의 원인 후보와 가중. status.ts의 rollInjury가 이 가운데 하나를 뽑는다 */
export type Causes = [cause: string, weight: number][]

/** 던지는 팔의 원인: 구종별(던진 수가 있으면 그것, 없으면 숙련도로 짐작). 무리가 큰 구종일수록 무겁다 */
function pitchCauses(p: Player, types: Partial<Record<PitchType, number>> | undefined, scale: number): Causes {
  const rep = repertoireOf(p)
  return PITCH_TYPES.flatMap((t): Causes => {
    const n = types ? types[t] ?? 0 : rep[t] !== undefined ? rep[t]! / 70 : 0
    return n > 0 ? [[`pitch:${t}`, n * scale * (INJURY[t] ?? 1)]] : []
  })
}

/** 타석 하나가 끝났을 때(경기 중) 원인 후보. 투수는 그 타석에서 던진 구종과 피로, 타자는 스윙·파울·사구·주루 */
export function inGameCauses(p: Player, pitching: boolean, onBase: boolean, fatigue: number, ev?: HurtEvent): Causes {
  if (pitching) return [...pitchCauses(p, ev?.types, 1), ['load', Math.max(0.5, (fatigue - 30) / 12)]]
  return [['swing', ev ? ev.swings : 3], ['foul', ev ? ev.fouls * 1.2 : 1], ['hbp', ev?.hbp ? 25 : 0], ['sprint', onBase ? 2 : 0.3], ['slide', onBase ? 1 : 0], ['load', 1]]
}

/** 경기 후 검진: 그 경기에서 한 일의 총합이 원인 후보다 */
export function afterCauses(p: Player, bat: BattingLine | undefined, pitches: number, chances: number, fatigue: number): Causes {
  if (p.position === 'P' || pitches > 0) return [...pitchCauses(p, undefined, Math.max(0.3, pitches / 30)), ['load', Math.max(0.5, (fatigue - 30) / 12)]]
  const b = bat
  return [['swing', (b?.pa ?? 0) * 0.7], ['sprint', (b ? b.h + b.bb : 0) * 0.5 + 0.5], ['slide', b ? b.sb + b.cs : 0], ['hbp', (b?.hbp ?? 0) * 8], ['fielding', chances * 0.3],
    ['diving', chances * 0.08], ['throw', chances * 0.06], ['collision', p.position === 'C' ? 0.3 : 0], ['load', 1]]
}

/** 훈련 중 원인 후보(훈련 종류별) */
export function trainingCauses(p: Player, kind: MyAction['kind']): Causes {
  const arm = p.position === 'P' ? pitchCauses(p, undefined, 3) : []
  switch (kind) {
    case 'pitching': return arm.length ? arm : [['swing', 1]]
    case 'batting': return [['swing', 3], ['foul', 1], ['load', 1]]
    case 'fielding': return [['fielding', 3], ['diving', 1], ['throw', 1.5], ['collision', 0.3], ['load', 0.5]]
    case 'conditioning': return [['sprint', 3], ['load', 2]]
    default: return [...arm, ['swing', 1], ['fielding', 1], ['sprint', 1], ['load', 1]]
  }
}

/** 스프링캠프 중 */
export const campCauses = (p: Player): Causes => p.position === 'P' ? [...pitchCauses(p, undefined, 1), ['load', 1]] : [['swing', 1], ['sprint', 1], ['fielding', 1], ['load', 1]]

const NOUN: Record<string, string> = { load: '누적된 피로', swing: '스윙', hbp: '사구', foul: '파울 타구', fielding: '타구 처리', diving: '다이빙', throw: '송구', slide: '슬라이딩', sprint: '전력 질주', collision: '충돌' }
/** 원인을 짧은 명사구로: "슬라이더 투구", "사구" */
export const causeNoun = (cause: string): string => cause.startsWith('pitch:') ? `${PITCH_INFO[cause.slice(6) as PitchType].nameKo.replace(/ 패스트볼$/, '')} 투구` : NOUN[cause] ?? cause
/** 부상 설명: "5회 슬라이더 투구 중", 경기 후에는 "경기 후 검진(슬라이딩)" */
export const howText = (where: string, cause: string | undefined): string => !cause ? (where === '경기 후' ? '경기 후 검진' : `${where} 중`) : where === '경기 후' ? `경기 후 검진(${causeNoun(cause)})` : `${where} ${causeNoun(cause)} 중`

export const PART_KO: Record<string, string> = { shoulder: '어깨', elbow: '팔꿈치', forearm: '전완·손목', hand: '손·손가락', trunk: '허리·옆구리', leg: '햄스트링·종아리', knee: '무릎', ankle: '발목', head: '머리' }
/** 부상 이력의 이름: "팔꿈치 염증 (팔꿈치 · 슬라이더 투구)" */
export const injuryLabel = (r: { name: string; part?: string; cause?: string; scar?: string }): string => (r.part ? `${r.name} (${PART_KO[r.part]}${r.cause ? ` · ${causeNoun(r.cause)}` : ''})` : r.name) + (r.scar ? ` · ${RATING_KO[r.scar as Rating] ?? r.scar} 저하` : '')
