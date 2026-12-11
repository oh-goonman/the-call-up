import { clausesOf, statNow } from './clauses'
import { salaryOf } from './market'
import { DEFER_PAY_YEARS } from './rules'
import type { Incentive, Terms, World } from './world'

/** total을 from 해부터 n년에 나눠 지급 예정표에 넣는다. 나머지는 첫 해. */
function schedule(world: World, total: number, from: number, n: number): void {
  const each = Math.floor(total / n)
  for (let k = 0; k < n; k++) {
    const amountK = k ? each : total - each * (n - 1)
    if (amountK > 0) world.me.payments.push({ year: from + k, amountK })
  }
}

const afterFee = (world: World, gross: number): number => Math.round(gross * (1 - world.me.agent.feePct / 100))

export function addSigningBonus(world: World, t: Terms): void {
  // 비시즌에는 올해 정산이 이미 끝났다
  schedule(world, clausesOf(t).bonusK ?? 0, world.year + (world.phase === 'offseason' ? 1 : 0), t.years)
}

function achieved(world: World, { kind, target }: Incentive, newAwards: number): boolean {
  if (kind === 'award') return newAwards > 0
  if (kind === 'allstar') return [...(world.allStars?.AL ?? []), ...(world.allStars?.NL ?? [])].includes(world.me.playerId)
  return statNow(world, kind) >= target
}

/** 시즌 끝 정산. 수수료를 뺀 금액을 earningsK에 더하고 돌려준다. */
export function settleSeasonMoney(world: World, newAwards: number): number {
  const me = world.me
  const c = me.seasonContract ?? world.status[me.playerId].contract
  const salary = c?.salaryK ?? salaryOf(world, me.playerId)
  const deferred = Math.round(salary * (c?.deferPct ?? 0))
  const bonus = c?.incentive && me.level === 'MLB' && achieved(world, c.incentive, newAwards) ? c.incentive.bonusK : 0
  const due = me.payments.filter(p => p.year <= world.year).reduce((n, p) => n + p.amountK, 0)
  me.payments = me.payments.filter(p => p.year > world.year)
  schedule(world, deferred, world.year + (c?.yearsLeft ?? 1), DEFER_PAY_YEARS)
  const got = afterFee(world, salary - deferred + bonus + due)
  me.earningsK += got
  me.seasonContract = null
  return got
}

/** 은퇴: 남은 지급을 모두 받는다. */
export function payOutstanding(world: World): void {
  world.me.earningsK += afterFee(world, world.me.payments.reduce((n, p) => n + p.amountK, 0))
  world.me.payments = []
}
