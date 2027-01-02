/**
 * ABS 존, 심판 판정, 프레이밍(물리 엔진 2단계. 아직 경기에는 쓰지 않는다). 단위 cm, 좌표는 throw.ts와 같다.
 */
import { clamp } from '../../util'
import { hashSeed, normal, createRng, type Rng } from '../rng'

export const BALL_R = 3.66
export const ZONE = { halfW: 43.18 / 2, top: 0.535, bottom: 0.27, sizeStep: 1.5, heightStep: 2.5 }   // Step: 규칙 통보 한 단계의 cm
/** 규칙 통보로 옮겨 간 존(env.ts의 size·height 상태). +면 넓게, 위로 */
export type ZoneRule = { size: number; height: number }
export type Zone = { halfW: number; bottom: number; top: number }

export function zoneOf(heightCm: number, rule?: ZoneRule): Zone {
  const s = ZONE.sizeStep * (rule?.size ?? 0), up = ZONE.heightStep * (rule?.height ?? 0)
  return { halfW: ZONE.halfW + s, bottom: heightCm * ZONE.bottom - s + up, top: heightCm * ZONE.top + s + up }
}

/** 공 테두리에서 존까지의 거리. 0 이하면 조금이라도 걸친 공(ABS 스트라이크) */
export function zoneDistance(x: number, z: number, zone: Zone): number {
  const dx = Math.abs(x) - zone.halfW, dz = Math.max(zone.bottom - z, z - zone.top)
  return (dx > 0 && dz > 0 ? Math.hypot(dx, dz) : Math.max(dx, dz)) - BALL_R
}

/** 화면·분석용 5×5 칸(0~24, 밖은 25). 가운데 3×3은 걸친 공까지 스트라이크인 넓이다 */
export function cellOf(x: number, z: number, zone: Zone): number {
  const { stepX, stepZ, midZ } = grid(zone)
  const c = Math.floor(x / stepX + 2.5), r = Math.floor((midZ - z) / stepZ + 2.5)
  return c < 0 || c > 4 || r < 0 || r > 4 ? 25 : r * 5 + c
}
/** 조준점의 칸(화면·저장의 '노린 곳'). 5×5 밖을 노려도 가장 가까운 칸으로 본다 */
export function targetCell(x: number, z: number, zone: Zone): number {
  const { stepX, stepZ, midZ } = grid(zone)
  return cellOf(clamp(x, -2.49 * stepX, 2.49 * stepX), clamp(z, midZ - 2.49 * stepZ, midZ + 2.49 * stepZ), zone)
}
/** 그 칸의 한가운데(투수가 노리는 지점) */
export function aimOf(cell: number, zone: Zone): { x: number; z: number } {
  const { stepX, stepZ, midZ } = grid(zone)
  return { x: ((cell % 5) - 2) * stepX, z: midZ + (2 - Math.floor(cell / 5)) * stepZ }
}
const grid = (zone: Zone) => ({ stepX: (2 * (zone.halfW + BALL_R)) / 3, stepZ: (zone.top - zone.bottom + 2 * BALL_R) / 3, midZ: (zone.top + zone.bottom) / 2 })

export const UMPIRE = {
  sd: { mlb: 3, aaa: 3.2, aa: 3.5, low: 4 },   // 판정 흔들림(cm). 경계에서 50%, ±3cm 84/16%, ±6cm 98/2%(MLB)
  ball: 0.4, strike: 0.6,                      // 볼 하나마다 존이 넓어지고 스트라이크 하나마다 좁아지는 cm
  command: 0.6,                                // 커맨드 100의 투수가 얻는 cm
  day: 0.5,                                    // 그날 심판 성향의 표준편차(cm)
  framing: 1, framingSpan: 40,                 // 포수 수비력 50±40에서 ±1cm
}
/** 그날 심판이 존을 넓게(+) 보는 정도. 저장하지 않고 경기를 가리키는 값에서 정한다 */
export const umpireDay = (...game: (string | number)[]): number => clamp(normal(createRng(hashSeed('umpire', ...game)), 0, UMPIRE.day), -1.2, 1.2)
export const framingShift = (catcherFielding: number): number => clamp((catcherFielding - 50) / UMPIRE.framingSpan, -1, 1) * UMPIRE.framing
export function zoneShift(balls: number, strikes: number, command: number, catcherFielding: number, day: number): number {
  return UMPIRE.ball * balls - UMPIRE.strike * strikes + UMPIRE.command * (command - 50) / 50 + day + framingShift(catcherFielding)
}

// 표준정규분포 누적확률(오차 1e-7 이하의 근사)
function phi(x: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(x))
  const tail = 0.39894228 * Math.exp((-x * x) / 2) * t * (0.31938153 + t * (-0.35656378 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))))
  return x > 0 ? 1 - tail : tail
}
export const strikeChance = (distance: number, shift: number, sd: number): number => phi((shift - distance) / sd)
export const callStrike = (distance: number, shift: number, sd: number, rng: Rng): boolean => rng.next() < strikeChance(distance, shift, sd)
