import { WOBA_MILLI } from '../sim/woba'
import { clamp } from '../util'
import { HIT_CONV } from './metrics'
import { frontOf, managerOf, marketOf, type Era, type FrontStyle } from './staff'
import type { StatLine, World } from './world'

/** 분석 활용도: 구단이 분석 자료를 얼마나 판단에 쓰는지. 자료 자체는 모든 구단에 똑같이 공개된다 */
type Usage = 'thin' | 'normal' | 'deep'
export const USAGE_W: Record<Usage, number> = { thin: 0.3, normal: 0.6, deep: 0.9 }
export const USAGE_LABEL: Record<Usage, string> = { thin: '얇음', normal: '보통', deep: '두터움' }

const FRONT_SCORE: Partial<Record<FrontStyle, number>> = { data: 1, bigMarket: 1, traditional: -1, smallMarket: -1 }

/** 프런트 성향 1점 + 시장 규모 0.5점으로 정한 활용도 */
export function usageOf(world: World, teamId: string): Usage {
  const m = marketOf(teamId)
  const score = (FRONT_SCORE[frontOf(world, teamId).style] ?? 0) + 0.5 * (m === 'big' ? 1 : m === 'small' ? -1 : 0)
  return score >= 1 ? 'deep' : score <= -1 ? 'thin' : 'normal'
}

const ERA_ACCEPT: Record<Era, number> = { analytic: 1.25, specialist: 1, classic: 0.6 }

/** 분석을 받아들이는 정도: 감독(그 분야 성향)과 프런트 성향의 평균 */
export function acceptOf(world: World, teamId: string, domain: 'order' | 'pitching'): number {
  const manager = ERA_ACCEPT[managerOf(world, teamId).style[domain]]
  const fs = frontOf(world, teamId).style
  const front = fs === 'data' ? 1.25 : fs === 'traditional' ? 0.6 : 1
  return (manager + front) / 2
}

/** 그 구단이 분석 자료를 실제 판단에 반영하는 비중(0~1) */
export const analyticsWeight = (world: World, teamId: string, domain: 'order' | 'pitching'): number =>
  Math.min(1, USAGE_W[usageOf(world, teamId)] * acceptOf(world, teamId, domain))

const MIN_BIP = 40
/** 투수 타자당 wOBA 차이를 점수로 옮기는 값(타자는 hitterScore의 HIT_CONV) */
const PITCH_CONV = 70

/**
 * 운을 가린 점수 보정(−1~1). 맞은 타구로 본 기대 wOBA와 실제 wOBA의 차이를 점수로 옮기고, 구단의 활용 비중만큼 반영한다.
 * 운이 나빴으면(기대보다 실제가 낮으면) 양수, 운이 좋았으면 음수.
 */
export function luckPoints(world: World, stat: StatLine, isP: boolean, teamId: string | undefined, trustIn?: number): number {
  if (!teamId && trustIn === undefined) return 0
  const l = isP ? stat.pitch : stat.bat, n = l.xn ?? 0, base = isP ? stat.pitch.bf : stat.bat.pa
  if (!n || !base) return 0
  const gap = ((isP ? (l.ww ?? 0) - (l.xw ?? 0) : (l.xw ?? 0) - (l.ww ?? 0))) / WOBA_MILLI / base   // 양수 = 운이 나빴다
  const w = (trustIn ?? analyticsWeight(world, teamId!, isP ? 'pitching' : 'order')) * (n / (n + MIN_BIP)) // trustIn: 보는 눈이 정해졌으면 그 성향이 운 보정을 믿는 정도
  return clamp(w * (isP ? PITCH_CONV : HIT_CONV) * gap, -1, 1)
}
