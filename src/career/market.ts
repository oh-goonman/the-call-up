import { contextOf } from './front-context'
import { createRng, hashSeed } from '../sim/rng'
import { deferDiscount } from './clauses'
import { LEVELS, TEAMS } from '../data/teams'
import { isUtility } from './generate'
import { careerValue, isStarter, roleOfRecord } from './perf'
import { overall } from './overall'
import {
  AGE_DECLINE_PER_YEAR, AGE_DECLINE_START, ARB_FACTOR, ARB_MIN_SERVICE, FA_SERVICE_YEARS, INITIAL_SPEND, SERVICE_DAYS_PER_YEAR, CBT_SURCHARGES, CBT_TAX_RATES, CBT_THRESHOLD_K, MARKET_BASE_OVERALL, MARKET_CAP_K, MARKET_EXP, MARKET_K, MINOR_LEVEL_SALARY_K, MINOR_SALARY_K, MIN_SALARY_K,
  PEN, STARTER_VALUE, TEAM_BUDGET_JITTER, TEAM_BUDGET_K, UTILITY_BONUS,
} from './rules'
import { moneyOf } from './front-money'
import { financeFactor } from './policy-ai'
import { clubKey, type World } from './world'
import { popularityValueMult } from './popularity'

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
  // 구원 투수는 보직이 값을 바꾼다: 중요한 보직일수록 성적을 크게 보고(PEN.weight), 보직 가치(PEN.value)를 더한다. 선발은 선발 자리 가치(STARTER_VALUE)를 더한다
  const role = p.position === 'P' ? roleOfRecord(world, id) : undefined
  const seat = role ? PEN.value[role] : isStarter(world, id) ? STARTER_VALUE : 0
  // 나이는 아래에서 따로 깎고, 계약은 값에서 다시 값이 나오지 않게 뺀다
  const s = overall(p) + careerValue(world, id, undefined, undefined, { future: true, skip: ['age', 'contract'] }) * (role ? PEN.weight[role] : 1) + seat + (isUtility(p) ? UTILITY_BONUS : 0) - MARKET_BASE_OVERALL
  const base = MIN_SALARY_K + MARKET_K * Math.max(0, s) ** MARKET_EXP
  const age = Math.max(0.2, 1 - AGE_DECLINE_PER_YEAR * Math.max(0, p.age - AGE_DECLINE_START))
  const fame = id === world.me?.playerId ? popularityValueMult(world) : 1   // 인기는 내 선수만 있다
  return Math.max(MIN_SALARY_K, Math.round(Math.min(MARKET_CAP_K, base * fame) * age))
}

/** 구단 예산. 시드와 팀으로만 정해져 시즌이 지나도 불변. */
export function teamBudget(world: World, teamId: string): number {
  const u = createRng(hashSeed(world.seed, 'budget', teamId)).next() * 2 - 1
  return Math.round(TEAM_BUDGET_K[teamId] * (1 + TEAM_BUDGET_JITTER * u))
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

/** 그 선수가 구단 연봉 총액에 차지하는 몫(40인이 아니면 0, 트레이드로 일부를 상대가 내면 그만큼만). 내보낼 때 총액에서 빠지는 돈이다 */
export const payrollShare = (world: World, teamId: string, id: string): number => world.forty[teamId].includes(id) ? Math.round(salaryOf(world, id) * shareOf(world, teamId, id)) : 0
export const payroll = (world: World, teamId: string): number => world.forty[teamId].reduce((s, id) => s + Math.round(salaryOf(world, id) * shareOf(world, teamId, id)),
  0) + retainedPaid(world, teamId)

/** 새 게임의 40인 연봉: 조정 전은 최저, 조정·FA 연차는 시장 가치로 잡고, 팀 총액이 예산의 INITIAL_SPEND가 되게 최저 연봉 위의 몫을 늘이거나 줄인다. */
export function setInitialSalaries(world: World): void {
  for (const t of TEAMS) {
    const over = world.forty[t.id].filter(id => id !== world.me.playerId).map(id => {
      const sy = Math.floor(world.status[id].mlbDays / SERVICE_DAYS_PER_YEAR)
      const share = sy < ARB_MIN_SERVICE ? 0 : sy < FA_SERVICE_YEARS ? ARB_FACTOR[sy - ARB_MIN_SERVICE] : 1
      return { id, extra: Math.max(0, marketValue(world, id) * share - MIN_SALARY_K) }
    })
    const raw = over.reduce((s, x) => s + x.extra, 0)
    const room = teamBudget(world, t.id) * INITIAL_SPEND * moneyOf(world, t.id).spend - payroll(world, t.id) // 지금은 모두 최저 연봉. 프런트 성향의 지출 의지를 곱한다
    const k = raw ? Math.max(0, room / raw) : 0
    for (const { id, extra } of over) world.status[id].contract!.salaryK = Math.min(MARKET_CAP_K, Math.round(MIN_SALARY_K + extra * k))
  }
}

/** 사치세 기준 총액: 지급 유예분은 현재 가치로 센다. */
export const cbtPayroll = (world: World, teamId: string): number => Math.round(world.forty[teamId].reduce((s, id) => {
  const c = world.status[id].contract
  return s + salaryOf(world, id) * shareOf(world, teamId, id) * (c?.deferPct ? 1 - c.deferPct * (1 - deferDiscount(c.yearsLeft)) : 1)
}, 0) + retainedPaid(world, teamId))

export function cbtTax(world: World, teamId: string): number {
  const over = cbtPayroll(world, teamId) - CBT_THRESHOLD_K, streak = world.cbtStreak?.[teamId] ?? 0
  if (over <= 0) return 0
  let tax = over * CBT_TAX_RATES[Math.min(streak, CBT_TAX_RATES.length - 1)]
  CBT_SURCHARGES.forEach((s, i) => {
    const band = Math.min(over, CBT_SURCHARGES[i + 1]?.from ?? Infinity) - s.from
    if (band > 0) tax += band * (streak ? s.repeat : s.first)
  })
  return Math.round(tax)
}

/** 예산 여유. 트레이드로 받은 현금은 더하고 준 현금은 뺀다. */
/** 구단이 쓰려는 예산: 시장 규모 예산에 프런트 성향의 지출 의지를 곱한 값 */
export const effectiveBudget = (world: World, teamId: string): number => Math.round(teamBudget(world, teamId) * moneyOf(world, teamId).spend * contextOf(world, teamId).spend * financeFactor(world, teamId)) // 성향 × 순위권 상황

export function payrollRoom(world: World, teamId: string): number {
  return effectiveBudget(world, teamId) - payroll(world, teamId) - cbtTax(world, teamId) + (world.cash?.[teamId] ?? 0)
}
