/**
 * 체형(명세: docs/specs/game-simulation.md): 키·몸무게·타석 방향은 능력치를 바꾸지 않고 물리 계산의 조건만 바꾼다.
 * 평균 체형(야수 185cm·88kg)이면 모든 값이 0이라 리그 평균을 맞춘 표(physics/tables.ts)를 그대로 쓴다.
 */
import { clamp } from '../util'
import { hashSeed } from './rng'
import type { Player } from './types'

export const BODY = {
  height: 185, weight: 88,
  heights: [165, 210], weights: [65, 130],   // 이 밖의 체형은 끝값으로 본다
  arm: 0.44, armDev: 30,                     // 팔 길이 = 키 × arm, 선수마다 ±armDev/1000
  leg: 0.47, legDev: 30, legMax: 8,          // 다리 길이 = 키 × leg ± legDev/1000. 평균과의 차이는 ±legMax cm까지 본다
  pace: 0.0012, stride: 0.0063,              // 다리 1cm마다 빨라지는 최고 속도 몫과 늦어지는 출발(초). 1베이스는 손해, 2베이스부터 이득
  turn: 0.0015, turnMax: 0.04,               // 몸무게 1kg마다 베이스를 한 번 돌 때 늦어지는 시간(초)
  firstRun: 3.5,                             // 1루까지 달리는 시간(초, 최고 속도 몫이 걸리는 구간)
  reachMax: 0.5, upMax: 0.8,                 // 옆·위로 더 닿는 거리(피트)의 상한
  lag: 0.002, lagMin: -0.04, lagMax: 0.06,   // 몸무게 1kg마다 늦어지는 출발(초)
  scoop: 0.008, scoopMax: 0.12,              // 1루수 키·팔 1cm마다 줄어드는 내야 송구 실책 몫
  left: -0.062, right: 0.038,                // 타석에서 1루까지(초). 왼쪽 타석 타석 몫(약 38%)으로 평균 0
}

/** 달리기 조건: lag 출발이 늦는 시간(초), pace 최고 속도에 더하는 몫, turn 베이스를 한 번 돌 때 늦어지는 시간(초) */
export type Run = { lag: number; pace?: number; turn?: number }
export const NO_RUN: Run = { lag: 0 }
/** reach 옆으로, up 위로 더 닿는 거리(피트), lag 몸무게로 출발이 늦는 시간(초), scoop 1루에서 송구를 더 받아 내는 몫.
 *  stride·pace는 다리 길이의 출발·최고 속도 몫으로 주루(runOf)에만 쓴다 */
export type Body = { reach: number; up: number; lag: number; stride: number; pace: number; scoop: number }

/** 팔 길이(cm). 개인차는 id에서 정한다(저장하지 않고, 생성 난수 흐름도 건드리지 않는다) */
export const armCm = (p: Pick<Player, 'id' | 'heightCm'>): number => limbCm(p, 'arm-length', BODY.arm, BODY.armDev)
export const legCm = (p: Pick<Player, 'id' | 'heightCm'>): number => limbCm(p, 'leg-length', BODY.leg, BODY.legDev)
function limbCm(p: Pick<Player, 'id' | 'heightCm'>, key: string, ratio: number, spread: number): number {
  const h = clamp(p.heightCm ?? BODY.height, BODY.heights[0], BODY.heights[1])
  const dev = (hashSeed(0, key, p.id) % (2 * spread + 1) - spread) / 1000
  return h * ratio * (1 + dev)
}

const MEMO = new WeakMap<object, Body>()   // 타구마다 묻는 값이라 선수당 한 번만 계산한다
export function bodyOf(p: Pick<Player, 'id' | 'heightCm' | 'weightKg'>): Body {
  let b = MEMO.get(p)
  if (b) return b
  const h = clamp(p.heightCm ?? BODY.height, BODY.heights[0], BODY.heights[1]), w = clamp(p.weightKg ?? BODY.weight, BODY.weights[0], BODY.weights[1])
  const dh = h - BODY.height, da = armCm(p) - BODY.height * BODY.arm, dl = clamp(legCm(p) - BODY.height * BODY.leg, -BODY.legMax, BODY.legMax)
  MEMO.set(p, b = {
    reach: clamp((da + 0.25 * dh) / 30.48, -BODY.reachMax, BODY.reachMax),
    up: clamp((dh + da) / 30.48, -BODY.upMax, BODY.upMax),
    lag: clamp((w - BODY.weight) * BODY.lag, BODY.lagMin, BODY.lagMax),
    stride: dl * BODY.stride,
    pace: dl * BODY.pace,
    scoop: clamp((dh + da) * BODY.scoop, -BODY.scoopMax, BODY.scoopMax),
  })
  return b
}

/** 주자의 달리기 조건: 몸무게와 다리 길이 */
export function runOf(p: Pick<Player, 'id' | 'heightCm' | 'weightKg'>): Required<Run> {
  const b = bodyOf(p)
  const w = clamp(p.weightKg ?? BODY.weight, BODY.weights[0], BODY.weights[1])
  return { lag: b.lag + b.stride, pace: b.pace, turn: clamp((w - BODY.weight) * BODY.turn, -BODY.turnMax, BODY.turnMax) }
}

/** 타자의 달리기 조건: lag·pace 모든 베이스, side 1루까지만(타석 방향) */
export type Legs = Run & { side: number }
export const NO_LEGS: Legs = { lag: 0, side: 0 }
export function batterLegs(batter: Pick<Player, 'id' | 'heightCm' | 'weightKg' | 'bats'>, pitcher: Pick<Player, 'throws'>): Legs {
  const left = batter.bats === 'L' || (batter.bats === 'S' && pitcher.throws !== 'L')
  return { ...runOf(batter), side: left ? BODY.left : BODY.right }
}
