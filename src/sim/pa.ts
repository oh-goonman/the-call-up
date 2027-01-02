import { platoonDelta } from './platoon'
import { familiarityDelta } from './familiarity'
import type { BattedBallType, FieldPosition, PitcherStyles, Player, Quality } from './types'
import { BATTER_STYLES, PITCHER_STYLES, type PaMods } from './styles'
import type { Dir, Zone } from './zones'
import type { Weather } from './weather'
import type { Env } from './env'
import type { Ball } from './physics/batted'
import type { ParkGeometry } from '../data/parks-geometry'
import type { AbsContext } from './physics/challenge'
import type { Situation } from './physics/intent'
import type { ThrowMemo } from './physics/plate'
import type { ZoneRule } from './physics/strike-zone'
import type { Level } from '../data/teams'

/** 타석 하나의 입력과 결과. 계산은 sim/physics/plate.ts가 한다 */
export type { Quality }
export type PaOutcome = 'K' | 'BB' | 'HBP' | '1B' | '2B' | '3B' | 'HR' | 'OUT'
export type PaContext = {
  batter: Player; pitcher: Player; defenseFielding: number; weather: Weather
  clutch: boolean; timesFaced: number; guessTarget: PitcherStyles['s1'] | null; postseason: boolean
  env?: Env   // 리그 환경(레벨·시즌·구장). 없으면 중립
  batterBoost?: number; pitcherBoost?: number   // 큰경기형: 그 선수의 능력치 가산
  fielders?: Partial<Record<FieldPosition, number>>   // 지금 수비 위치별 야수의 수비력. 없으면 defenseFielding(팀 평균)을 쓴다
  fielderStats?: Partial<Record<FieldPosition, { speed: number; arm: number; reach?: number; up?: number; lag?: number }>>   // 야수의 주력·어깨와 체형(물리 엔진의 수비 판정). 없으면 50·평균
  park?: ParkGeometry // 물리 엔진의 홈 구장 윤곽. 없으면 표준형
  abs?: AbsContext   // ABS 챌린지가 있는 경기의 상황. 없으면 챌린지 없음
  sit?: () => Situation   // 지금 주자·아웃·다음 타자(투구 의도). 없으면 상황 없음
  level?: Level   // 이 경기의 레벨(심판 흔들림). 없으면 메이저
  throwMemo?: ThrowMemo // 한 경기 동안 투수의 구종 궤적을 담아 두는 곳. 없으면 매번 계산한다
  zoneRule?: ZoneRule // 규칙 통보로 옮겨 간 스트라이크존. 없으면 처음 존
  frame?: { n: number; cm: number }   // 존 밖인데 스트라이크가 된 공의 수와 존에서 벗어난 거리 합(cm). 포수 기록용
  umpDay?: number // 그날 심판의 존 성향(cm). 없으면 0
  freshP?: number; freshB?: number   // 메이저 새 얼굴 정도(0~1): 투수·타자. 없으면 0
}
export type PaResult = { outcome: PaOutcome; bbType: BattedBallType | null; quality: Quality | null; pitches: number; zone?: Zone; dir?: Dir; ball?: Ball }



/** 양쪽 스타일의 배수 목록과 능력치 가감을 모은다 */
export function styleMods(ctx: PaContext) {
  const b = ctx.batter.batStyles, p = ctx.pitcher.pitchStyles!
  const list: PaMods[] = [
    BATTER_STYLES.s1[b.s1].pa, BATTER_STYLES.s2[b.s2].pa,
    PITCHER_STYLES.s1[p.s1].pa, PITCHER_STYLES.s2[p.s2].pa,
    p.s5 && PITCHER_STYLES.s5[p.s5].pa,
  ].filter((m): m is PaMods => !!m)
  const bClutch = ctx.clutch ? BATTER_STYLES.s3[b.s3]?.clutch : undefined
  const pClutch = ctx.clutch ? PITCHER_STYLES.s3[p.s3]?.clutch : undefined
  if (bClutch) list.push(bClutch)
  if (pClutch) list.push(pClutch)
  const finisher = ctx.clutch && p.s5 ? PITCHER_STYLES.s5[p.s5].clutch : undefined
  if (finisher) list.push(finisher)

  // 같은 타석에서 같은 배수를 여러 번 묻는다: 한 번 계산한 값은 담아 둔다
  const cache: Partial<Record<Exclude<keyof PaMods, 'ratingDelta'>, number>> = {}
  const mult = (key: Exclude<keyof PaMods, 'ratingDelta'>) => (cache[key] ??= list.reduce((m, x) => m * (x[key] ?? 1), 1))
  const batterDelta = (ctx.batterBoost ?? 0) + platoonDelta(ctx.batter, ctx.pitcher) + familiarityDelta({ timesFaced: ctx.timesFaced, pitcher: ctx.pitcher, freshPitcher: ctx.freshP, freshBatter: ctx.freshB }) + (BATTER_STYLES.s2[b.s2].pa?.ratingDelta ?? 0) + (bClutch?.ratingDelta ?? 0) + (pClutch?.ratingDelta ?? 0) // 심리전은 타자에게
  const pitcherDelta = (ctx.pitcherBoost ?? 0) + (PITCHER_STYLES.s2[p.s2].pa?.ratingDelta ?? 0) + (ctx.postseason && p.s2 === 'maxEffort' ? 3 : 0)
  return { mult, batterDelta, pitcherDelta }
}
