import { agentPerks } from './agents'
import { CLAUSE_PREMIUM, DEFER_MAX_PCT, DEFER_PAY_YEARS, DEFER_RATE, INCENTIVE_P, MIN_SALARY_K } from './rules'
import type { Clauses, Incentive, Terms, World } from './world'

export function clausesOf(t: Terms): Clauses {
  const { years, salaryK, minor, ...rest } = t
  return Object.fromEntries(Object.entries(rest).filter(([, v]) => v)) as Clauses
}

/** 올해 내 타석·이닝·경기 수. */
export function statNow(world: World, kind: 'pa' | 'ip' | 'g'): number {
  const s = world.stats[world.me.playerId]
  return !s ? 0 : kind === 'pa' ? s.bat.pa : kind === 'ip' ? s.pitch.outs / 3 : s.g
}

function chance(world: World, { kind, target }: Incentive): number {
  if (kind === 'allstar' || kind === 'award') return INCENTIVE_P.honor
  return statNow(world, kind) >= target ? INCENTIVE_P.reached : INCENTIVE_P.missed
}

/** 유예분 1의 현재 가치(계약 연수 years). */
export function deferDiscount(years: number): number {
  let discounted = 0
  for (let k = 1; k <= DEFER_PAY_YEARS; k++) discounted += (1 + DEFER_RATE) ** -(years / 2 + k) / DEFER_PAY_YEARS
  return discounted
}

/** 구단이 보는 연 가치. */
export function valueK(world: World, t: Terms): number {
  let m = 1 - (t.deferPct ?? 0) * (1 - deferDiscount(t.years))
  // 내게 유리해 연봉이 깎이는 조항은 에이전트가 덜어 준다
  const add = (p: number) => { m += p > 0 ? p * (1 - agentPerks(world).clauseOff) : p }
  const by = t.option?.by
  if (by === 'vesting') { // 달성할 것 같을수록 선수 옵션에, 아니면 구단 옵션에 가깝다
    const p = chance(world, { ...t.option!.vest!, bonusK: 0 })
    add(p * CLAUSE_PREMIUM.playerOption + (1 - p) * CLAUSE_PREMIUM.clubOption)
  } else if (by) add(CLAUSE_PREMIUM[`${by}Option`])
  if (t.optOutAfter) add(CLAUSE_PREMIUM.optOut)
  if (t.noTrade) add(CLAUSE_PREMIUM.noTrade)
  if (t.noDemotion) add(CLAUSE_PREMIUM.noDemotion)
  const a = (t.bonusK ?? 0) / t.years + (t.incentive ? t.incentive.bonusK * chance(world, t.incentive) : 0)
  return t.salaryK * m + a
}

/** 같은 조항·연수에서 연 가치가 value 이하인 최대 정수 연봉(조항 값이 value를 넘으면 음수). */
export function salaryFor(world: World, value: number, t: Terms): number {
  const at = (salaryK: number) => valueK(world, { ...t, salaryK })
  const a = at(0)
  let s = Math.floor((value - a) / (at(1) - a))
  while (at(s) > value) s--
  while (at(s + 1) <= value) s++
  return s
}

export function clauseError(t: Terms): string | null {
  const int = (x: number, lo: number, hi: number) => Number.isInteger(x) && x >= lo && x <= hi
  const { bonusK, deferPct, incentive, option, optOutAfter } = t
  if (bonusK !== undefined && !int(bonusK, 0, t.salaryK * t.years)) return '계약금은 0 이상, 총연봉 이하여야 합니다'
  if (deferPct !== undefined && !(deferPct >= 0 && deferPct <= DEFER_MAX_PCT)) return `유예 비율은 0~${DEFER_MAX_PCT * 100}%여야 합니다`
  if (incentive && !(incentive.target > 0 && int(incentive.bonusK, 0, t.salaryK))) return '인센티브 목표는 0보다 크고, 금액은 연봉 이하여야 합니다'
  if (option && !int(option.salaryK, MIN_SALARY_K, Infinity)) return '옵션 연봉은 최저 연봉 이상이어야 합니다'
  if (option?.by === 'vesting' && !(option.vest && int(option.vest.target, 1, Infinity))) return '베스팅 조건은 1 이상의 정수여야 합니다'
  if (optOutAfter !== undefined && !int(optOutAfter, 1, t.years - 1)) return '옵트아웃은 계약 기간 중이어야 합니다'
  return null
}
