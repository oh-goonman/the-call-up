import { platoonDelta } from './platoon'
import type { Player } from './types'

/**
 * 감독의 벤치 활용 성향(전통·80~00년대·현대)이 정하는 대타·대주자·대수비 기준. 고정 문턱이 아니라 그 순간의 이득으로 정한다.
 * 이득 = (대타 후보의 타격 점수 + 상성) − (지금 타자의 타격 점수 + 상성). 능력치 표준편차가 약 5라서 문턱도 그 눈금이다.
 */
export type BenchEra = 'classic' | 'specialist' | 'analytic'
export type BenchParams = {
  gain: number          // 대타 이득 문턱
  clutch: number        // 득점권이거나 접전 후반일 때 문턱에서 더 빼는 값
  from: number          // 대타·대주자를 보는 첫 이닝
  diff: number          // 이 점수 차 이내일 때만 낸다
  runner: number        // 대주자는 주자보다 이만큼 빨라야 한다
  platoon: number       // 좌우 상성을 얼마나 보는가(0이면 안 본다)
  defFrom: number       // 리드 중 대수비 교체를 보는 첫 이닝
  defGap: number        // 대수비는 주전보다 수비 능력치가 이만큼 높아야 한다
  noDefense: number     // 수비 못 하는 대타를 내기 시작하는 이닝(0이면 안 낸다)
  noDefenseDiff: number // 그때 허용하는 점수 차
  rotate: boolean       // 6~9번 가운데 가장 약한 타자 차례에 벤치를 돌려 쓴다
}
export const BENCH: Record<BenchEra, BenchParams> = {
  classic:    { gain: 6, clutch: 2, from: 7, diff: 2, runner: 18, platoon: 0,   defFrom: 8, defGap: 10, noDefense: 0, noDefenseDiff: 0, rotate: true },
  specialist: { gain: 6, clutch: 1, from: 7, diff: 3, runner: 12, platoon: 0.6, defFrom: 8, defGap: 8,  noDefense: 8, noDefenseDiff: 2, rotate: true },
  analytic:   { gain: 5.5, clutch: 1, from: 6, diff: 4, runner: 10, platoon: 1,   defFrom: 7, defGap: 6,  noDefense: 6, noDefenseDiff: 4, rotate: false },
}

/** 이 성향이 대타 후보를 보는 타격 점수(상성 포함) */
export function pinchScore(era: BenchEra, p: Player, pitcher: Player): number {
  const b = p.bat, p0 = BENCH[era].platoon * platoonDelta(p, pitcher)
  if (era === 'classic') return b.contact * 0.7 + b.power * 0.3
  if (era === 'specialist') return b.contact * 0.5 + b.power * 0.5 + p0
  return b.eye * 0.35 + b.contact * 0.35 + b.power * 0.3 + p0
}
