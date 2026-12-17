import { createRng, hashSeed } from '../sim/rng'
import { deferDiscount } from './clauses'
import { LEVELS, TEAMS } from '../data/teams'
import { isUtility } from './generate'
import { perfBonus } from './perf'
import { overall } from './overall'
import {
  AGE_DECLINE_PER_YEAR, AGE_DECLINE_START, CBT_TAX_RATE, CBT_THRESHOLD_K, MARKET_BASE_OVERALL, MARKET_CAP_K, MARKET_EXP, MARKET_K, MINOR_LEVEL_SALARY_K, MINOR_SALARY_K, MIN_SALARY_K,
  TEAM_BUDGET_BASE_K, TEAM_BUDGET_SPREAD, UTILITY_BONUS,
} from './rules'
import { clubKey, type World } from './world'

/** 현재 연봉. 계약이 없으면 40인은 최저, 그 밖은 마이너 연봉. */
export function salaryOf(world: World, id: string): number {
  const c = world.status[id].contract
  if (c) return c.salaryK
  const inForty = TEAMS.some(t => world.forty[t.id].includes(id))
  if (TEAMS.some(t => world.clubs[clubKey(t.id, 'MLB')].includes(id))) return MIN_SALARY_K
  if (inForty) return MINOR_SALARY_K
  const level = LEVELS.find(l => l !== 'MLB' && TEAMS.some(t => world.clubs[clubKey(t.id, l)].includes(id)))
  return level && level !== 'MLB' ? MINOR_LEVEL_SALARY_K[level] : MINOR_LEVEL_SALARY_K.AAA
}

/** 연 적정 연봉(K$). 능력치의 제곱에 비례하고 노령 감가가 붙는다. */
export function marketValue(world: World, id: string): number {
  const p = world.players[id]
  const s = overall(p) + perfBonus(world, id) + (isUtility(p) ? UTILITY_BONUS : 0) - MARKET_BASE_OVERALL
  const base = MIN_SALARY_K + MARKET_K * Math.max(0, s) ** MARKET_EXP
  const age = Math.max(0.2, 1 - AGE_DECLINE_PER_YEAR * Math.max(0, p.age - AGE_DECLINE_START))
  return Math.max(MIN_SALARY_K, Math.round(Math.min(MARKET_CAP_K, base) * age))
}

/** 구단 예산. 시드와 팀으로만 정해져 시즌이 지나도 불변. */
export function teamBudget(world: World, teamId: string): number {
  const u = createRng(hashSeed(world.seed, 'budget', teamId)).next() * 2 - 1
  return TEAM_BUDGET_BASE_K * (1 + TEAM_BUDGET_SPREAD * u)
}

/** 팀이 그 선수의 연봉에서 내는 비율. 다른 팀이 일부를 부담하면 그만큼 준다. */
const shareOf = (world: World, teamId: string, id: string): number => {
  const r = world.status[id].contract?.retained
  return r && r.teamId !== teamId ? 1 - r.pct : 1
}

/** 트레이드로 보내고도 계속 내는 연봉(K$). 선수가 지금 그 팀 40인에 있으면 이미 전액이 잡혀 있다. */
const retainedPaid = (world: World, teamId: string): number => (world.retained ?? []).reduce((s, id) => {
  const c = world.status[id]?.contract
  return c?.retained?.teamId === teamId && c.yearsLeft > 0 && !world.forty[teamId].includes(id) ? s + Math.round(c.salaryK * c.retained.pct) : s
}, 0)

export const payroll = (world: World, teamId: string): number => world.forty[teamId].reduce((s, id) => s + Math.round(salaryOf(world, id) * shareOf(world, teamId, id)),
  0) + retainedPaid(world, teamId)

/** 사치세 기준 총액: 지급 유예분은 현재 가치로 센다. */
export const cbtPayroll = (world: World, teamId: string): number => Math.round(world.forty[teamId].reduce((s, id) => {
  const c = world.status[id].contract
  return s + salaryOf(world, id) * shareOf(world, teamId, id) * (c?.deferPct ? 1 - c.deferPct * (1 - deferDiscount(c.yearsLeft)) : 1)
}, 0) + retainedPaid(world, teamId))

export const cbtTax = (world: World, teamId: string): number => Math.round(Math.max(0, cbtPayroll(world, teamId) - CBT_THRESHOLD_K) * CBT_TAX_RATE)

/** 예산 여유. 트레이드로 받은 현금은 더하고 준 현금은 뺀다. */
export const payrollRoom = (world: World, teamId: string): number => teamBudget(world, teamId) - payroll(world, teamId) - cbtTax(world, teamId) + (world.cash?.[teamId] ?? 0)
