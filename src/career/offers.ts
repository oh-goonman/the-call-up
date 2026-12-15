import { TEAMS, type Level } from '../data/teams'
import { createRng, hashSeed } from '../sim/rng'
import type { Player } from '../sim/types'
import { entryFor } from './draft'
import { LEVEL_MEAN } from './generate'
import { teamBudget } from './market'
import { overall } from './overall'
import { INTL_BONUS_MAX_K, INTL_BONUS_MIN_K, TEAM_BUDGET_BASE_K, TEAM_BUDGET_SPREAD } from './rules'
import type { MyPlayerInput } from './generate'
import { buildLeague, clubKey, type ClubKey, type Entry, type World } from './world'

/** rank: 메이저 전력 순위(1이 가장 강함). bat·arm: 메이저 야수·투수의 평균 종합. rival: 넘어야 할 선수의 종합(야수는 같은 포지션 최고, 투수는 선발 다섯째). 없으면 null */
export type Offer = { teamId: string; bonusK: number; rank: number; bat: number; arm: number; rival: number | null }
type Players = Record<string, Player>
type Clubs = Record<ClubKey, string[]>

export const teamStrength = (players: Players, clubs: Clubs, teamId: string, pitchers?: boolean): number => {
  const ids = clubs[clubKey(teamId, 'MLB')].filter(id => pitchers === undefined || (players[id].position === 'P') === pitchers)
  return ids.reduce((s, id) => s + overall(players[id]), 0) / ids.length
}

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x))

/** 내 포지션이 얇고 자금이 넉넉한 구단일수록, 좋은 선수는 강팀에게서도 제안을 받는다 */
export function offersFor(seed: number, me: Player, entry: Entry, level: Level, players: Players, clubs: Clubs, count = 3): Offer[] {
  if (entry.kind === 'draft') return []
  const rng = createRng(hashSeed(seed, 'offers'))
  const strength = new Map(TEAMS.map(t => [t.id, teamStrength(players, clubs, t.id)]))
  const ranked = [...TEAMS].sort((a, b) => strength.get(b.id)! - strength.get(a.id)!).map(t => t.id)
  const bats = new Map(TEAMS.map(t => [t.id, teamStrength(players, clubs, t.id, false)]))
  const arms = new Map(TEAMS.map(t => [t.id, teamStrength(players, clubs, t.id, true)]))
  const average = [...strength.values()].reduce((a, b) => a + b, 0) / TEAMS.length
  const quality = clamp((overall(me) - LEVEL_MEAN[level]) / 15, -1, 1)
  const teams = TEAMS.map(t => {
    const mates = clubs[clubKey(t.id, level)].map(id => players[id])
      .filter(p => p.id !== me.id && p.position === me.position).map(p => Math.round(overall(p))).sort((a, b) => b - a)
    const rival = mates[me.position === 'P' ? 4 : 0] ?? null
    const need = clamp((LEVEL_MEAN[level] - (rival ?? LEVEL_MEAN[level] - 10)) / 8, -1.5, 1.5)
    const money = (teamBudget({ seed } as World, t.id) / TEAM_BUDGET_BASE_K - 1) / TEAM_BUDGET_SPREAD // −1~1
    const weight = Math.exp(1.5 * need + 0.7 * money + quality * (strength.get(t.id)! - average))
    return { teamId: t.id, rival, need, money, weight }
  })
  const out: Offer[] = []
  while (out.length < count && teams.length) {
    let at = rng.next() * teams.reduce((s, t) => s + t.weight, 0), i = 0
    while (i < teams.length - 1 && (at -= teams[i].weight) > 0) i++
    const [t] = teams.splice(i, 1)
    const worth = (1 + 0.25 * t.money) * (1 + 0.1 * t.need) * (0.9 + 0.2 * rng.next())
    const bonusK = entry.bonusK && Math.round(clamp(entry.bonusK * worth, INTL_BONUS_MIN_K, INTL_BONUS_MAX_K))
    out.push({ teamId: t.teamId, bonusK, rank: ranked.indexOf(t.teamId) + 1, bat: Math.round(bats.get(t.teamId)!), arm: Math.round(arms.get(t.teamId)!), rival: t.rival })
  }
  return out
}

/** 생성 화면에서 보여 줄 제안. 같은 시드·선수면 createWorld가 같은 것을 만든다 */
export function entryOffers(input: { seed: number; me: MyPlayerInput }): Offer[] {
  const { players, clubs, me, level } = buildLeague(input)
  return offersFor(input.seed, me, entryFor(me, level), level, players, clubs)
}
