import type { BattingLine, PitchingLine } from '../sim/game'
import { normal, randInt, type Rng } from '../sim/rng'
import type { InjurySpec, PlayerStatus } from './world'
import { clamp } from '../util'


/** 그날 컨디션 보정(능력치에 더한다). 피로가 높을수록, 스타일 변경 적응 중일수록 낮다. */
export function conditionDelta(rng: Rng, fatigue: number, adaptDays: number): number {
  return clamp(Math.round(normal(rng, 0, 1.5) - Math.max(0, fatigue - 50) / 12) - (adaptDays > 0 ? 2 : 0), -6, 4)
}

/** 한 경기에 나온 피로. 많이 던지고 많이 들어설수록, 고생한 경기(주자·실점·범타)일수록 크다. 투수는 투구 기록만 본다 */
export function gameFatigue(bat: BattingLine | undefined, pitch: PitchingLine | undefined): number {
  if (pitch) return Math.round(1 + pitch.pitches / 9 + (pitch.h + pitch.bb + pitch.hbp) * 0.3 + pitch.r * 0.5)
  if (!bat) return 1
  return Math.round(1 + bat.pa * 0.2 + (bat.ab - bat.h) * 0.6 + (bat.h + bat.bb + bat.hbp) * 0.2 + bat.sb + bat.cs)
}

const INJURIES: Record<InjurySpec['severity'], { names: string[]; min: number; max: number }> = {
  minor: { names: ['근육 뭉침', '손가락 타박상', '경미한 허리 통증', '발목 염좌'], min: 2, max: 10 },
  moderate: { names: ['햄스트링 부분 손상', '팔꿈치 염증', '어깨 근육 염좌', '옆구리 근육 파열'], min: 11, max: 40 },
  major: { names: ['팔꿈치 인대 파열', '어깨 관절와순 손상', '십자인대 파열', '손목 골절'], min: 41, max: 120 },
}

export function rollInjury(rng: Rng, o: { pitcher: boolean; pitches: number; fatigue: number; risk?: number }): InjurySpec | null {
  const p = (o.pitcher ? 0.003 + o.pitches * 0.00005 + o.fatigue * 0.00003 : 0.002 + o.fatigue * 0.00003) * (o.risk ?? 1)
  if (rng.next() >= p) return null
  const u = rng.next()
  const severity: InjurySpec['severity'] = u < 0.6 ? 'minor' : u < 0.9 ? 'moderate' : 'major'
  const t = INJURIES[severity]
  return { name: t.names[randInt(rng, 0, t.names.length - 1)], severity, minDays: t.min, maxDays: t.max }
}

export const midpointDays = (s: InjurySpec): number => Math.round((s.minDays + s.maxDays) / 2)

/** 등판 뒤 쉬어야 하는 일수(`availableFromDay = day + 이 값`). */
export const pitcherRest = (pitches: number, starter: boolean): number =>
  starter ? 5 : pitches >= 35 ? 3 : pitches >= 20 ? 2 : 1

/** day 전날까지 이어 던진 일수. 더블헤더 2차전이면 오늘 던진 몫은 뺀다 */
export const penStreak = (st: PlayerStatus, day: number): number =>
  st.lastPitchDay === day - 1 ? st.streak ?? 0 : st.lastPitchDay === day ? (st.streak ?? 1) - 1 : 0
