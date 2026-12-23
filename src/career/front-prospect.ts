import { actingStyle } from './front-context'
import { normalizeStyles, type FrontStyle } from './staff'
import type { World } from './world'

/**
 * 프런트 성향이 유망주 운영에 주는 태도. 구단 수로 가중한 리그 평균이 곱은 1, 합은 0이 되게 보정해서 리그 전체의 거래·보호 규모가 유지된다.
 */
type ProspectParams = {
  prospect: number  // 마이너 유망주를 치는 값에 곱한다(트레이드)
  protect: number   // 룰5 대비 40인 보호에서 유망주에게 더하는 능력치: 클수록 일찍 보호한다
  lean: number      // 승률에 더해 contend/rebuild를 가르는 값: 클수록 순위가 낮아도 우승을 노린다
}
const RAW: Record<FrontStyle, ProspectParams> = {
  winNow:      { prospect: 0.80, protect: -0.8, lean: 0.04 },
  rebuild:     { prospect: 1.25, protect: 0.8,  lean: -0.05 },
  develop:     { prospect: 1.35, protect: 1.0,  lean: -0.03 },
  data:        { prospect: 1.00, protect: 0.0,  lean: 0.0 },
  traditional: { prospect: 0.95, protect: -0.5, lean: 0.01 },
  bigMarket:   { prospect: 0.85, protect: -0.3, lean: 0.04 },
  smallMarket: { prospect: 1.10, protect: 0.3,  lean: -0.02 },
}

const normalized = (): Record<FrontStyle, ProspectParams> => normalizeStyles(RAW, { mult: ['prospect'], add: ['protect', 'lean'] })
export const FRONT_PROSPECT = normalized()

export const prospectOf = (world: World, teamId: string): ProspectParams => FRONT_PROSPECT[actingStyle(world, teamId)]
