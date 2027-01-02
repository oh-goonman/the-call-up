import type { PaOutcome } from './pa'
import type { ChallengeRec } from './physics/challenge'
import type { PitchType } from './repertoire'

/**
 * 투구 기록과 칸. 타석 계산은 sim/physics/plate.ts가 한다.
 * 칸은 5×5 격자(포수 시점): 번호 1~25는 위에서 아래, 왼쪽에서 오른쪽 순서이고 가운데 3×3(7~9, 12~14, 17~19)이 스트라이크존이다.
 * 코드의 칸 번호는 0~24(번호 − 1), 격자 밖(크게 빠진 공)은 OFF(25)다.
 */
const OFF = 25
type CellClass = 'heart' | 'edge' | 'ring' | 'waste' | 'off'
export const CELLS: Record<Exclude<CellClass, 'off'>, number[]> = {
  heart: [12],
  edge: [6, 7, 8, 11, 13, 16, 17, 18],
  ring: [1, 2, 3, 5, 9, 10, 14, 15, 19, 21, 22, 23],
  waste: [0, 4, 20, 24],
}
export const CELL_CLASS: CellClass[] = Array.from({ length: 26 }, (_, c) =>
  c === OFF ? 'off' : (Object.keys(CELLS) as (keyof typeof CELLS)[]).find(k => CELLS[k].includes(c))!)

export const PITCH_PARAMS = {
  // 번트: 칸별로 댈 확률, 헛스윙, 파울
  buntSwing: { heart: 0.9, edge: 0.85, ring: 0.3, waste: 0.02, off: 0 } as Record<CellClass, number>, buntMiss: 0.05, buntFoul: 0.15,
  // 구종 고르기: 계열별 기본 비중(일반 / 타자가 유리한 카운트 / 2스트라이크), 같은 손 타자·반대 손 타자 보정, 계열 안의 포심 가산
  use: { fastball: [0.52, 0.66, 0.36], breaking: [0.27, 0.20, 0.38], offspeed: [0.21, 0.14, 0.26] } as Record<'fastball' | 'breaking' | 'offspeed', number[]>,
  sameHand: { breaking: 1.2, offspeed: 0.75 }, oppHand: { breaking: 0.85, offspeed: 1.3 }, fourBonus: 1.5,
}

export type PitchKind = 'B' | 'C' | 'S' | 'F' | 'X' | 'H'   // 볼, 루킹 스트라이크, 헛스윙, 파울, 인플레이, 몸에 맞는 공
export type PitchRec = { b: number; s: number; target: number; cell: number; mph: number; type: PitchType; kind: PitchKind; res?: PaOutcome; abs?: ChallengeRec
  x?: number; z?: number; d?: number; late?: number }   // 도착점(cm, 포수 시점), 존까지 거리(cm, 0 이하면 걸친 공), 휘두른 타이밍 오차(ms, +면 늦음)
/** 타석 도중에 일어나는 일(도루, 견제, 폭투 등)을 경기 쪽이 처리하는 자리. 'stop'이면 타석을 멈춘다(3아웃이나 끝내기) */
export type PitchHooks = {
  before?: (b: number, s: number, pitchNo: number) => 'stop' | void   // 투구 전: 도루, 견제, 보크
  after?: (cell: number, kind: PitchKind, at?: { x: number; z: number }) => 'stop' | void   // 투구 뒤: 폭투·포일. at은 공이 홈을 지난 자리(새 투타 엔진)
  bunt?: boolean       // 이 타석은 번트를 댄다
  hitAndRun?: boolean  // 주자가 달리니 타자는 스윙 쪽으로 기운다
}
/** 표시용 구속(mph). 구속 능력치 50이 약 93.5이고 10점에 3mph. 피로·연투 등 그날의 가감이 든 구속을 넣는다. 경기 결과에는 쓰지 않는다 */
export const mphOf = (velocity: number, n = 0): number => Math.round((93.5 + 0.3 * (velocity - 50) + ((n * 7) % 5 - 2) * 0.3) * 10) / 10

