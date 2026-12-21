import { TEAMS } from '../data/teams'
import { TEAM_BUDGET_K } from './rules'
import { actingStyle } from './front-context'
import { frontProbs, type FrontStyle } from './staff'
import type { World } from './world'

/**
 * 프런트 성향이 재정에 주는 태도. 시장 규모 등급의 예산과 사치세 기준선은 그대로 두고, 얼마나 쓰려 하는지만 바꾼다.
 * 1보다 크면 예산보다 더 쓰려는 구단(사치세도 감수하는 쪽)이고, 값은 예산 크기로 가중한 리그 평균이 1이 되게 보정해서 리그 전체 연봉 총액이 유지된다.
 */
export type MoneyParams = {
  spend: number   // 예산의 얼마까지 쓰려 하는가(연봉 여력·초기 연봉 총액에 곱한다)
}
const RAW: Record<FrontStyle, MoneyParams> = {
  winNow:      { spend: 1.08 },   // 공격적 지출
  rebuild:     { spend: 0.85 },   // 절약, 미래 투자
  develop:     { spend: 0.94 },   // 안정적, 중간 지출
  data:        { spend: 1.00 },   // 효율 중심
  traditional: { spend: 0.97 },   // 보수적, 안정 지출
  bigMarket:   { spend: 1.10 },   // 매우 공격적 지출
  smallMarket: { spend: 0.88 },   // 강한 비용 통제
}

/** 성향별 예산 기대값(구단 분포 × 그 구단 예산). 연봉 총액 기준 평균을 맞출 때 가중치로 쓴다 */
export function budgetWeights(): Record<FrontStyle, number> {
  const w: Record<FrontStyle, number> = { winNow: 0, rebuild: 0, develop: 0, data: 0, traditional: 0, bigMarket: 0, smallMarket: 0 }
  for (const t of TEAMS) { const p = frontProbs(t.id); for (const s of Object.keys(w) as FrontStyle[]) w[s] += p[s] * TEAM_BUDGET_K[t.id] }
  return w
}

function normalized(): Record<FrontStyle, MoneyParams> {
  const w = budgetWeights(), total = Object.values(w).reduce((a, b) => a + b, 0)
  const styles = Object.keys(RAW) as FrontStyle[]
  const mean = (k: keyof MoneyParams) => styles.reduce((s, st) => s + RAW[st][k] * w[st], 0) / total
  const out = {} as Record<FrontStyle, MoneyParams>
  for (const st of styles) out[st] = { spend: RAW[st].spend / mean('spend') }
  return out
}
export const FRONT_MONEY = normalized()

export const moneyOf = (world: World, teamId: string): MoneyParams => FRONT_MONEY[actingStyle(world, teamId)]
