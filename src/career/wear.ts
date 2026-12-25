import type { PlayerStatus } from './world'

/**
 * 누적 피로(장기 상태). 피로가 "오늘 얼마나 지쳤나"라면 누적 피로는 "이번 시즌 몸이 얼마나 닳았나"다.
 * 피로가 높은 날이 이어지면 쌓이고 아주 천천히 빠진다. 능력치는 깎지 않고, 피로 회복을 늦추고 부상 위험을 올린다.
 */
export const WEAR = {
  high: 5, perHigh: 30,        // 경기에 나온 날: 그날 끝 피로가 high를 넘는 만큼 ÷ perHigh 쌓인다(피로 20이면 +0.5)
  restDecay: 0.5,              // 경기에 나오지 않은 날 빠진다
  ilDecay: 1,                  // 부상 중에는 하루 이만큼 빠진다
  pitchDiv: 22,                // 투수는 등판마다 투구 수 ÷ 이만큼 더 쌓인다(100구 선발이면 약 +4.5)
  recovery: 0.3,               // 누적 100이면 하루 피로 회복이 이만큼(30%) 덜 된다
  risk: 0.6,                   // 누적 100이면 부상 확률 × (1 + 0.6)
  riskNorm: 1.09,              // 리그 평균 부상률을 지금과 같게 맞추는 나눗수(보정: 한 시즌 부상 건수 비교)
  seasonKeep: 0.3,             // 새 시즌을 시작할 때 남는 몫
  autoRest: 5,                 // 빠르게 넘길 때 휴식 기준을 누적 ÷ 이만큼 낮춘다
  managerRest: 4,              // 감독이 쉬게 할지 볼 때 피로에 누적 ÷ 이만큼 더한다
  talk: 70,                    // 메디컬 몸 관리 면담을 여는 누적 피로
}

export const wearOf = (st: Pick<PlayerStatus, 'wear'>): number => st.wear ?? 0
/** 저장 크기를 줄이려고 0.1 단위로 두고 0이면 지운다 */
const set = (st: PlayerStatus, v: number) => { const r = Math.round(Math.min(100, Math.max(0, v)) * 10) / 10; if (r) st.wear = r; else delete st.wear }
const add = (st: PlayerStatus, d: number) => set(st, wearOf(st) + d)

/** 하루 끝(피로 회복 전): 경기에 나온 날은 그날 피로만큼 쌓이고, 쉰 날은 빠진다 */
export function wearDay(st: PlayerStatus, played: boolean): void {
  if (st.injury || st.il) return add(st, -WEAR.ilDecay)
  if (played) add(st, Math.max(0, st.fatigue - WEAR.high) / WEAR.perHigh)
  else add(st, -WEAR.restDecay)
}
/** 투수의 등판: 투구 수만큼 쌓인다 */
export const wearPitch = (st: PlayerStatus, pitches: number): void => { if (pitches > 0) add(st, pitches / WEAR.pitchDiv) }
/** 피로 회복량(음수)에 곱한다: 누적이 높을수록 덜 풀린다 */
export const recoveryMult = (st: Pick<PlayerStatus, 'wear'>): number => 1 - WEAR.recovery * wearOf(st) / 100
/** 부상 확률 배수 */
export const wearRisk = (st: Pick<PlayerStatus, 'wear'>): number => (1 + WEAR.risk * wearOf(st) / 100) / WEAR.riskNorm
/** 새 시즌: 대부분 풀리고 extra(AFL·WBC)만큼 남는다 */
export const wearSeason = (st: PlayerStatus, extra = 0): void => set(st, wearOf(st) * WEAR.seasonKeep + extra)
/** 바로 줄인다(메디컬 휴식) */
export const easeWear = (st: PlayerStatus, d: number): void => add(st, -d)
/** 바로 더한다(AFL·WBC를 뛴 몸) */
export const addWear = (st: PlayerStatus, d: number): void => add(st, d)
