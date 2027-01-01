/**
 * 플레이스타일을 물리의 원인으로 옮기는 표(3단계). 스타일의 능력치 가감은 선수 능력치에, 타구 성향(dist)은 선수의 dist에 이미 들어 있다.
 */
import type { Player } from '../types'

/** bat 배트 속도 가감(mph), see·timing·place 눈·타이밍·배트 위치 오차 배수, widen 휘두르는 존을 넓히는 폭(cm) */
export type BatCause = { bat: number; see: number; timing: number; place: number; widen: number }
export const STYLE_NONE = { bat: { bat: 0, see: 1, timing: 1, place: 1, widen: 0 } as BatCause }
export function batCause(_batter: Player): BatCause { return STYLE_NONE.bat }
