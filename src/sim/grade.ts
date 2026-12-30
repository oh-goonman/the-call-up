/** 숙련도(0~100)를 화면에 보이는 다섯 등급. 내부 값은 그대로이고 보여 주는 방식만 다르다. 숙련부터 경기에서 맡을 수 있다(70) */
export const GRADES = ['미숙', '부족', '보통', '숙련', '능숙'] as const
/** 등급 포인트 1~5 */
export const gradeOf = (v: number): number => (v >= 80 ? 5 : v >= 70 ? 4 : v >= 60 ? 3 : v >= 50 ? 2 : 1)
export const gradeName = (v: number): string => GRADES[gradeOf(v) - 1]
/** 만들 때 그 등급에서 시작하는 값 */
export const gradeValue = (points: number): number => 30 + 10 * points
/** 다음 등급까지 찬 정도(0~1). 맨 위 등급은 100까지 */
export function gradeProgress(v: number): number {
  const at = gradeOf(v), from = at === 1 ? 0 : gradeValue(at), to = at === 5 ? 100 : gradeValue(at + 1)
  return Math.max(0, Math.min(1, (v - from) / (to - from)))
}
