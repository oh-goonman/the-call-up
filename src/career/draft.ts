import { TEAMS, type Level } from '../data/teams'
import type { Player } from '../sim/types'
import { createRng, hashSeed, randInt } from '../sim/rng'
import { LEVEL_MEAN } from './generate'
import { overall } from './overall'
import { DRAFT_AGE, DRAFT_ROUNDS, DRAFT_SCORE_SD, DRAFT_SLOT_POINTS, INTL_AGE, INTL_BONUS_MAX_K, INTL_BONUS_MIN_K } from './rules'
import type { Entry } from './world'

export function slotBonusK(pick: number): number {
  const i = Math.max(1, DRAFT_SLOT_POINTS.findIndex(([p]) => p >= pick))
  const [p0, k0] = DRAFT_SLOT_POINTS[i - 1], [p1, k1] = DRAFT_SLOT_POINTS[i]
  return Math.round(k0 + (k1 - k0) * (pick - p0) / (p1 - p0))
}

export function entryFor(player: Player, level: Level): Entry {
  const s = (overall(player) - LEVEL_MEAN[level]) / DRAFT_SCORE_SD
  const q = Math.min(1, Math.max(0, 0.5 - 0.4 * s)) // 0이 최고
  const within = ([lo, hi]: [number, number]) => player.age >= lo && player.age <= hi
  if (player.nationality === 'USA' && within(DRAFT_AGE)) {
    const pick = 1 + Math.round(q * (DRAFT_ROUNDS * TEAMS.length - 1))
    return { kind: 'draft', round: Math.ceil(pick / TEAMS.length), pick, bonusK: slotBonusK(pick) }
  }
  if (player.nationality !== 'USA' && within(INTL_AGE))
    return { kind: 'intl', round: 0, pick: 0, bonusK: Math.round(INTL_BONUS_MAX_K * (INTL_BONUS_MIN_K / INTL_BONUS_MAX_K) ** q) }
  return { kind: 'free', round: 0, pick: 0, bonusK: 0 }
}

export function initialDraftOrder(seed: number): string[] {
  const rng = createRng(hashSeed(seed, 'draftOrder'))
  const ids = TEAMS.map(t => t.id)
  for (let i = ids.length - 1; i > 0; i--) {
    const j = randInt(rng, 0, i)
    ;[ids[i], ids[j]] = [ids[j], ids[i]]
  }
  return ids
}
