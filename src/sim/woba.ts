/** wOBA 가중치: 볼넷·사구·1·2·3루타·홈런. 삼진과 아웃(실책 포함)은 0 */
export const WOBA: Record<string, number> = { BB: 0.69, HBP: 0.72, '1B': 0.88, '2B': 1.25, '3B': 1.58, HR: 2.04 }
/** 타구 기대 결과 [홈런, 1루타, 2루타, 3루타] 확률의 wOBA 값 */
export const WOBA_X = [2.04, 0.88, 1.25, 1.58]
/** 선수 기록의 기대·실제 wOBA 합(xw·ww)은 소수 오차와 저장 크기를 피하려고 이 값을 곱한 정수로 쌓는다 */
export const WOBA_MILLI = 1000
export const xwoba = (x: readonly number[]): number => x.reduce((a, p, i) => a + p * WOBA_X[i], 0)
