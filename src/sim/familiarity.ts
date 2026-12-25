import type { Player } from './types'
import { armSlotOf } from './arm-slot'

/**
 * 낯섦과 익숙함. 타자와 투수가 서로를 얼마나 아는지가 타자 능력치를 조금 바꾼다(좌우 상성과 같은 방식).
 * A 경기 안 대결 횟수: 첫 대결은 투수 유리, 타순이 돌수록 타자 유리. 팔색조는 타자 쪽 이득을 줄인다
 * B 새 얼굴: 메이저에 막 올라온 투수(크게)·타자(작게)는 상대에게 자료가 없다. 메이저 출전이 쌓이면 사라진다
 * C 드문 유형: 사이드암·언더핸드·변칙파. 같은 경기 세 번째 대결부터 줄어든다
 * 맞대결 기록은 표본이 작아 예측력이 거의 없어 쓰지 않는다
 */
export const FAM = {
  tto: [-0.3, 0.9, 2.1, 2.9],    // 대결 1·2·3·4번째 이상의 타자 가감(리그 평균이 0에 가깝도록: 구원 투수 때문에 첫 대결 타석이 가장 많다)
  arsenalTto: 0.5,                // 팔색조는 타자 쪽 이득(+)에 이만큼 곱한다
  rare: { side: 0.2, under: 0.3, funky: 2.0 } as Record<string, number>,   // 투수 쪽 낯섦(타자에게서 뺀다)
  rareLate: 0.4,                  // 세 번째 대결부터 드문 유형 효과에 곱한다
  freshP: 2.5, freshB: 1.2,       // 새 얼굴이 완전히 낯설 때의 가감(투수는 타자에게서 빼고, 타자는 타자에게 더한다)
  outsFade: 60, abFade: 100,      // 메이저 통산 아웃·타수가 이만큼 쌓이면 새 얼굴 효과가 사라진다
  serviceDays: 172,               // 지난 시즌까지 메이저 등록 일수가 이만큼이면 새 얼굴이 아니다(예전부터 뛴 선수)
}

/** 메이저 새 얼굴 정도(0~1). 1이면 처음 보는 선수 */
export function freshness(st: { mlbDays: number; seasonMlbDays: number; mlbAb?: number; mlbOuts?: number; seasonMlbAb?: number; seasonMlbOuts?: number }, pitcher: boolean): number {
  if (st.mlbDays - st.seasonMlbDays >= FAM.serviceDays) return 0
  const n = pitcher ? (st.mlbOuts ?? 0) + (st.seasonMlbOuts ?? 0) : (st.mlbAb ?? 0) + (st.seasonMlbAb ?? 0)
  return Math.max(0, 1 - n / (pitcher ? FAM.outsFade : FAM.abFade))
}

/** 이 타석에서 타자 능력치에 더하는 값 */
export function familiarityDelta(o: { timesFaced: number; pitcher: Pick<Player, 'id' | 'armSlot' | 'pitchStyles'>; freshPitcher?: number; freshBatter?: number }): number {
  const t = Math.max(1, o.timesFaced), late = t >= 3
  let a = FAM.tto[Math.min(t, FAM.tto.length) - 1]
  if (a > 0 && o.pitcher.pitchStyles?.s5 === 'arsenal') a *= FAM.arsenalTto
  const rare = (FAM.rare[armSlotOf(o.pitcher)] ?? 0) + (o.pitcher.pitchStyles?.s1 === 'funky' ? FAM.rare.funky : 0)
  return a - rare * (late ? FAM.rareLate : 1) - FAM.freshP * (o.freshPitcher ?? 0) + FAM.freshB * (o.freshBatter ?? 0)
}
