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
  reachMax: 0.5, upMax: 0.8,                 // 옆·위로 더 닿는 거리(피트)의 상한
  lag: 0.002, lagMin: -0.04, lagMax: 0.06,   // 몸무게 1kg마다 늦어지는 출발(초)
  scoop: 0.008, scoopMax: 0.12,              // 1루수 키·팔 1cm마다 줄어드는 내야 송구 실책 몫
  left: -0.062, right: 0.038,                // 타석에서 1루까지(초). 왼쪽 타석 타석 몫(약 38%)으로 평균 0
}

/** reach 옆으로, up 위로 더 닿는 거리(피트), lag 출발이 늦는 시간(초), scoop 1루에서 송구를 더 받아 내는 몫 */
export type Body = { reach: number; up: number; lag: number; scoop: number }

/** 팔 길이(cm). 개인차는 id에서 정한다(저장하지 않고, 생성 난수 흐름도 건드리지 않는다) */
export function armCm(p: Pick<Player, 'id' | 'heightCm'>): number {
  const h = clamp(p.heightCm ?? BODY.height, BODY.heights[0], BODY.heights[1])
  const dev = (hashSeed(0, 'arm-length', p.id) % (2 * BODY.armDev + 1) - BODY.armDev) / 1000
  return h * BODY.arm * (1 + dev)
}

const MEMO = new WeakMap<object, Body>()   // 타구마다 묻는 값이라 선수당 한 번만 계산한다
export function bodyOf(p: Pick<Player, 'id' | 'heightCm' | 'weightKg'>): Body {
  let b = MEMO.get(p)
  if (b) return b
  const h = clamp(p.heightCm ?? BODY.height, BODY.heights[0], BODY.heights[1]), w = clamp(p.weightKg ?? BODY.weight, BODY.weights[0], BODY.weights[1])
  const dh = h - BODY.height, da = armCm(p) - BODY.height * BODY.arm
  MEMO.set(p, b = {
    reach: clamp((da + 0.25 * dh) / 30.48, -BODY.reachMax, BODY.reachMax),
    up: clamp((dh + da) / 30.48, -BODY.upMax, BODY.upMax),
    lag: clamp((w - BODY.weight) * BODY.lag, BODY.lagMin, BODY.lagMax),
    scoop: clamp((dh + da) * BODY.scoop, -BODY.scoopMax, BODY.scoopMax),
  })
  return b
}

/** 타자의 달리기 조건: lag 모든 베이스, side 1루까지만(타석 방향) */
export type Legs = { lag: number; side: number }
export const NO_LEGS: Legs = { lag: 0, side: 0 }
export function batterLegs(batter: Pick<Player, 'id' | 'heightCm' | 'weightKg' | 'bats'>, pitcher: Pick<Player, 'throws'>): Legs {
  const left = batter.bats === 'L' || (batter.bats === 'S' && pitcher.throws !== 'L')
  return { lag: bodyOf(batter).lag, side: left ? BODY.left : BODY.right }
}
