import { NATIONALITY_WEIGHTS, TEAMS, type Level, type Nationality } from '../data/teams'
import type { Player } from '../sim/types'
import { createRng, hashSeed, pickWeighted, randInt, type Rng } from '../sim/rng'
import { generatePlayer, LEVEL_MEAN } from './generate'
import { overall } from './overall'
import { CBT_PICK_DROP, DRAFT_AGE, DRAFT_LAST_BONUS, DRAFT_ROUNDS, DRAFT_SCORE_SD, DRAFT_SLOT_POINTS, DRAFT_TOP_BONUS, INTAKE_AGE_WEIGHT, INTL_AGE, INTL_AGE_NEW, INTL_BONUS_MAX_K, INTL_BONUS_MIN_K, INTL_MEAN_BONUS } from './rules'
import { clubKey, freshStatus, type Entry, type World } from './world'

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

export function initialDraftOrder(seed: number, strength?: (teamId: string) => number): string[] {
  const rng = createRng(hashSeed(seed, 'draftOrder'))
  // 전력이 약한 구단부터. 시드마다 조금씩 뒤섞인다(전력을 모르면 무작위)
  return TEAMS.map(t => ({ id: t.id, score: (strength?.(t.id) ?? 0) + (rng.next() - 0.5) * 2 }))
    .sort((a, b) => a.score - b.score).map(t => t.id)
}

/** 다음 지명 순서: MLB 승률이 낮은 팀부터, 같으면 id순. */
export function nextDraftOrder(world: World): string[] {
  const pct = (id: string) => { const s = world.standings[clubKey(id, 'MLB')]; return s.w + s.l ? s.w / (s.w + s.l) : 0 }
  return TEAMS.map(t => t.id).sort((a, b) => pct(a) - pct(b) || (a < b ? -1 : 1))
}

export type Prospect = { nationality: Nationality; age: number; mean: number }

/** 신인을 구단 ROK의 최저 overall(나이 많으면 더 낮게 친다) 선수 자리에 같은 포지션으로 넣고 추가된 id를 돌려준다. 자리보다 많은 신인은 버린다. */
export function intake(world: World, rng: Rng, teamId: string, prospects: Prospect[], usedNames: Set<string>): string[] {
  const club = world.clubs[clubKey(teamId, 'ROK')]
  const keep = new Set([world.me.playerId, world.me.pendingTrade?.swapped, ...world.forty[teamId], ...world.waivers.map(w => w.id)])
  const worth = (id: string) => overall(world.players[id]) - INTAKE_AGE_WEIGHT * (world.players[id].age - 21)
  const targets = club.filter(id => !keep.has(id) && !world.status[id].il)
    .sort((a, b) => worth(a) - worth(b) || (a < b ? -1 : 1))
  return prospects.slice(0, targets.length).map((p, k) => {
    const out = targets[k]
    const rookie = generatePlayer(rng, { level: 'ROK', position: world.players[out].position, mean: p.mean, nationality: p.nationality, usedNames })
    let id = rookie.id, n = 1
    while (world.players[id]) id = `${rookie.id}-${n++}`
    club[club.indexOf(out)] = id
    delete world.players[out]; delete world.status[out]; delete world.stats[out]
    world.players[id] = { ...rookie, id, age: p.age }; world.status[id] = freshStatus()
    return id
  })
}

const namesOf = (world: World): Set<string> => new Set(Object.values(world.players).map(p => p.name))

/** 전체 지명 순번별 팀 id: 1라운드(사치세 팀 하락) → PPI → 보상 → 2라운드부터. */
export function draftSequence(world: World): string[] {
  const order = world.draftOrder
  // +0.5: 내려간 자리에 원래 있던 팀 바로 뒤
  const key = (id: string) => order.indexOf(id) + (world.cbtPenalty.includes(id) ? CBT_PICK_DROP + 0.5 : 0)
  const extra = (kind: 'ppi' | 'comp') => world.extraPicks.filter(p => p.kind === kind).map(p => p.teamId)
  return [...[...order].sort((a, b) => key(a) - key(b)), ...extra('ppi'), ...extra('comp'),
    ...Array.from({ length: DRAFT_ROUNDS - 1 }, () => order).flat()]
}

export function runAmateurDraft(world: World): { teamId: string; id: string; pick: number }[] {
  const rng = createRng(hashSeed(world.seed, 'draft', world.year)), usedNames = namesOf(world)
  const sequence = draftSequence(world), total = sequence.length
  world.extraPicks = []; world.cbtPenalty = []
  return world.draftOrder.flatMap(teamId => {
    const picks = sequence.flatMap((id, i) => id === teamId ? [i + 1] : [])
    const prospects = picks.map((pick): Prospect => ({
      nationality: 'USA', age: randInt(rng, ...DRAFT_AGE),
      mean: LEVEL_MEAN.ROK + DRAFT_TOP_BONUS + (DRAFT_LAST_BONUS - DRAFT_TOP_BONUS) * (pick - 1) / (total - 1),
    }))
    return intake(world, rng, teamId, prospects, usedNames).map((id, r) => ({ teamId, id, pick: picks[r] }))
  }).sort((a, b) => a.pick - b.pick)
}

export function runIntlSigning(world: World): { teamId: string; id: string }[] {
  const rng = createRng(hashSeed(world.seed, 'intl', world.year)), usedNames = namesOf(world)
  const weights = { ...NATIONALITY_WEIGHTS, USA: 0 }
  return world.draftOrder.flatMap(teamId => {
    const prospects = INTL_MEAN_BONUS.map((bonus): Prospect =>
      ({ nationality: pickWeighted(rng, weights), age: randInt(rng, ...INTL_AGE_NEW), mean: LEVEL_MEAN.ROK + bonus }))
    return intake(world, rng, teamId, prospects, usedNames).map(id => ({ teamId, id }))
  })
}
