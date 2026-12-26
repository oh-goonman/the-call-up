import { BATTER_STYLES, choices, PITCHER_STYLES, type StyleEffect } from '../sim/styles'
import type { BatRating, PitchRating } from '../sim/types'
import { RATING_KO } from './decisions'
import { type Rating, type World } from './world'

type StyleAxis = 's1' | 's2' | 's3' | 's5'
type StyleOpinion = { tone: 'good' | 'ok' | 'bad'; line: string }

const BAT: BatRating[] = ['contact', 'power', 'eye', 'speed', 'fielding', 'arm']
const PITCH: PitchRating[] = ['velocity', 'stuff', 'movement', 'control', 'command', 'stamina']
/** 능력치 보정이 있는 스타일은 오르는 것이 핵심 능력이다. 보정이 없는 스타일은 여기 적는다. 둘 다 없으면 따지지 않는다 */
const BAT_KEYS: Record<string, Rating[]> = {
  slugEye: ['power', 'eye'], hardGb: ['contact', 'power'], pullAir: ['power'],   // 올라운더는 핵심 능력이 없다(따지지 않음)
  firstPitch: ['contact'], grind: ['eye'], speed: ['speed'], guess: ['eye'], onBase: ['eye'], freeSwing: ['power'],
  clutch: ['power'], teamBatting: ['contact'], oppo: ['contact'], calm: ['eye'],
  gamble: ['speed', 'fielding'], steady: ['fielding'], smart: ['speed', 'fielding'],
}
const PITCH_KEYS: Record<string, Rating[]> = {
  aggressive: ['control'], cat: ['command', 'stuff'], contact: ['movement'], maxEffort: ['velocity', 'stamina'], tempo: ['control'],
  strikeout: ['stuff', 'velocity'], doublePlay: ['movement'], mind: ['control'], calculated: ['control', 'command'],
  fastball: ['velocity'], breaking: ['stuff'], offspeed: ['movement'], arsenal: ['movement'],
}
const EDGE = 3 // 내 능력 평균과 이만큼 벌어지면 잘 맞거나 우려된다

/** 핵심 능력이 내 평균보다 얼마나 높은지와 그 능력들. 핵심 능력이 없으면 null */
function fit(world: World, axis: StyleAxis, value: string): { score: number; keys: Rating[] } | null {
  const p = world.players[world.me.playerId], isP = p.position === 'P'
  const ratings = (isP ? p.pitch! : p.bat) as Partial<Record<Rating, number>>
  const table = (isP ? PITCHER_STYLES : BATTER_STYLES)[axis] as Record<string, StyleEffect>
  const ratingsUp = table[value]?.ratings
  const keys = ratingsUp
    ? Object.entries(ratingsUp).filter(([, v]) => (v as number) > 0).map(([k]) => k as Rating)
    : (isP ? PITCH_KEYS : BAT_KEYS)[value] ?? []
  if (!keys.length) return null
  const mean = (list: readonly Rating[]) => list.reduce((a, k) => a + ratings[k]!, 0) / list.length
  return { score: mean(keys) - mean(isP ? PITCH : BAT), keys }
}

export function styleOpinion(world: World, axis: StyleAxis, value: string): StyleOpinion {
  const f = fit(world, axis, value)
  if (!f || Math.abs(f.score) < EDGE) return { tone: 'ok', line: '해 볼 만합니다.' }
  const names = f.keys.map(k => RATING_KO[k]).join('·')
  return f.score > 0 ? { tone: 'good', line: `${names} 쪽이 강점이라 잘 맞습니다.` } : { tone: 'bad', line: `지금 ${names} 수치로는 우려됩니다.` }
}

/** 코치가 권할 1축. 지금 것이 우려이고 잘 맞는 것이 있을 때만 */
export function coachProposal(world: World): string | null {
  const p = world.players[world.me.playerId]
  const cur = p.position === 'P' ? p.pitchStyles!.s1 : p.batStyles.s1
  if (styleOpinion(world, 's1', cur).tone !== 'bad') return null
  const best = choices((p.position === 'P' ? PITCHER_STYLES : BATTER_STYLES).s1 as Record<string, StyleEffect>)
    .flatMap(v => (styleOpinion(world, 's1', v).tone === 'good' ? [[v, fit(world, 's1', v)!.score] as const] : []))
    .sort((a, b) => b[1] - a[1])[0]
  return best?.[0] ?? null
}
