import type { Nationality } from '../data/teams'
import type { Repertoire } from './repertoire'
import type { ArmSlot } from './arm-slot'

export type BatRating = 'contact' | 'power' | 'eye' | 'speed' | 'fielding' | 'arm'
export type PitchRating = 'velocity' | 'stuff' | 'movement' | 'control' | 'command' | 'stamina'
export type Position = 'P' | 'C' | '1B' | '2B' | '3B' | 'SS' | 'LF' | 'CF' | 'RF' | 'DH'
export type FieldPosition = Exclude<Position, 'P' | 'DH'>
export type BattedBallType = 'GB' | 'LD' | 'FB' | 'PU'
export type Quality = 'weak' | 'medium' | 'hard' | 'barrel'
export type BattedBallDist = Record<BattedBallType, number> & { pull: number }

export type BatterStyles = {
  s1: 'power' | 'contact' | 'eye' | 'gap' | 'slugEye' | 'allround' | 'hardGb' | 'pullAir' | 'glove' | 'speedster'
  s2: 'firstPitch' | 'grind' | 'speed' | 'guess' | 'onBase' | 'freeSwing'
  s3: 'clutch' | 'teamBatting' | 'oppo' | 'calm'
  s5?: 'runner' | 'defender' | 'cannon' | 'balanced' | 'gamble' | 'steady' | 'smart'   // 운동 능력(뒤의 셋은 예전 저장). 없으면 balanced(4축 멘탈은 내 선수의 careerStyle)
}
export type PitcherStyles = {
  s1: 'power' | 'command' | 'funky' | 'groundball' | 'flyball' | 'eater' | 'doctorK'
  s2: 'aggressive' | 'cat' | 'contact' | 'maxEffort' | 'tempo'
  s3: 'strikeout' | 'doublePlay' | 'mind' | 'calculated'
  s5?: 'fastball' | 'breaking' | 'offspeed' | 'arsenal'   // 구종 구성(주무기 계열, 팔색조). 없으면 보정 없음
}

export type Player = {
  id: string
  name: string
  nationality: Nationality
  age: number
  heightCm: number
  weightKg: number
  bats: 'L' | 'R' | 'S'
  throws: 'L' | 'R'
  position: Position
  bat: Record<BatRating, number>
  pitch: Record<PitchRating, number> | null
  batStyles: BatterStyles
  pitchStyles: PitcherStyles | null
  repertoire?: Repertoire | null  // 투수의 구종별 숙련도 0~100. 없으면 5축 기본 구성
  armSlot?: ArmSlot               // 투구폼. 내 투수만 저장하고 AI는 id로 정한다(armSlotOf)
  dist: BattedBallDist
  posSkill: Record<FieldPosition, number> | null
}

/** 이 숙련도 이상이면 그 포지션을 소화할 수 있는 선수로 본다. */
export const ELIGIBLE_SKILL = 70
