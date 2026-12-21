import { actingStyle } from './front-context'
import { styleWeights, type FrontStyle } from './staff'
import type { World } from './world'

/**
 * 프런트 성향이 FA 영입에 주는 태도. 기본 규칙(능력 마진·주당 한도)은 그대로 두고 성향별로 얼마나 서두르고 무엇을 보는지만 바꾼다.
 * margin·age는 구단 수로 가중한 리그 평균이 0이 되게 보정해서 리그 전체 영입 규모가 유지된다.
 */
export type SignParams = {
  margin: number    // FA_SIGN_MARGIN에 더하는 값: 음수면 적극적으로 영입한다
  age: number       // 30세보다 10살 젊을 때 FA의 평가에 더하는 능력치: 음수면 베테랑을 선호한다
  perWeek: number   // 구단이 한 번에 영입하는 최대 건수(기본 2)
  thrift: number    // 시장 가치를 넘겨 부르는 몸값의 허용 비율(넘으면 영입하지 않는다)
}
const RAW: Record<FrontStyle, SignParams> = {
  winNow:      { margin: -0.8, age: -1.0, perWeek: 3, thrift: Infinity },   // 당장의 전력, 베테랑도 환영
  rebuild:     { margin: 0.8,  age: 2.0,  perWeek: 1, thrift: Infinity },   // 젊은 선수만 노린다
  develop:     { margin: 0.6,  age: 1.5,  perWeek: 1, thrift: Infinity },   // 빈자리만 메운다
  data:        { margin: 0.4,  age: 0.0,  perWeek: 2, thrift: 0.04 },       // 가성비
  traditional: { margin: 0.2,  age: -1.5, perWeek: 2, thrift: Infinity },   // 검증된 베테랑
  bigMarket:   { margin: -0.8, age: 0.0,  perWeek: 3, thrift: Infinity },   // 스타 영입에 거침없다
  smallMarket: { margin: 0.6,  age: 0.5,  perWeek: 2, thrift: 0.02 },       // 싼 선수만
}

function normalized(): Record<FrontStyle, SignParams> {
  const w = styleWeights(), total = Object.values(w).reduce((a, b) => a + b, 0)
  const styles = Object.keys(RAW) as FrontStyle[]
  const mean = (k: 'margin' | 'age') => styles.reduce((s, st) => s + RAW[st][k] * w[st], 0) / total
  const out = {} as Record<FrontStyle, SignParams>
  for (const st of styles) out[st] = { ...RAW[st], margin: RAW[st].margin - mean('margin'), age: RAW[st].age - mean('age') }
  return out
}
export const FRONT_SIGN = normalized()

export const signOf = (world: World, teamId: string): SignParams => FRONT_SIGN[actingStyle(world, teamId)]
