import { TEAMS } from '../data/teams'
import { frontOf, marketOf, type FrontStyle } from './staff'
import type { World } from './world'

/**
 * 프런트 성향이 승격·강등(콜업·강등) 판단에 주는 기준값.
 * 곱하는 값(swap·dfa·games·mlb·idle)은 1이 기준, 더하는 값(promote·patience)은 0이 기준이다.
 * 아래 값은 성향별 초안이고, 구단 분포로 가중 평균해서 리그 평균이 기준과 같아지게 보정한다.
 */
export type MoveParams = {
  swap: number       // AI 구단의 AAA 콜업·교체 마진 배수(작을수록 빨리 올린다)
  dfa: number        // 강등·DFA 마진 배수(클수록 부진해도 오래 기회를 준다)
  games: number      // 승격·강등에 필요한 최소 경기 수 배수(내 선수)
  mlb: number        // 메이저 승격 마진 배수(내 선수)
  idle: number       // '거의 못 뛴다' 판정 기간 배수(내 선수)
  promote: number    // 프런트의 승격 점수 문턱을 낮추는 값(내 선수)
  patience: number   // 강등 전에 기다리는 정도를 늘리는 값(내 선수)
  protect: number    // 연봉이 높은 선수를 내리기 어려운 정도(0~1)
}
const MULT = ['swap', 'dfa', 'games', 'mlb', 'idle'] as const
const ADD = ['promote', 'patience'] as const

const RAW: Record<FrontStyle, MoveParams> = {
  winNow:      { swap: 0.70, dfa: 0.80, games: 0.75, mlb: 0.8, idle: 0.8, promote: 1,   patience: -2, protect: 0 },   // 빠른 콜업, 부진하면 빠른 강등
  rebuild:     { swap: 0.85, dfa: 1.40, games: 1.00, mlb: 0.9, idle: 1.3, promote: 0.5, patience: 3,  protect: 0 },   // 콜업은 적극, 부진해도 오래 기회
  develop:     { swap: 0.90, dfa: 1.30, games: 1.10, mlb: 0.9, idle: 1.2, promote: 1,   patience: 2,  protect: 0 },   // 준비된 유망주 적극 콜업, 강등은 신중
  data:        { swap: 0.90, dfa: 0.90, games: 0.80, mlb: 1.0, idle: 1.0, promote: 0.5, patience: -1, protect: 0 },   // 성적(지표)이 좋으면 빨리, 나빠지면 빨리
  traditional: { swap: 1.40, dfa: 1.20, games: 1.40, mlb: 1.3, idle: 1.2, promote: -1,  patience: 1,  protect: 0 },   // 콜업은 느리고 검증을 오래 요구
  bigMarket:   { swap: 0.80, dfa: 0.90, games: 0.85, mlb: 0.9, idle: 0.9, promote: 0.5, patience: -1, protect: 0 },   // 즉시전력은 빠른 콜업, 밀리면 빠른 교체
  smallMarket: { swap: 0.90, dfa: 1.20, games: 1.00, mlb: 1.0, idle: 1.0, promote: 0.5, patience: 0,  protect: 1 },   // 저연봉 콜업 적극, 고연봉 부진은 못 내림
}

/** 성향별 구단 수의 기대값(프런트 생성 분포와 같다) */
export function styleWeights(): Record<FrontStyle, number> {
  const w: Record<FrontStyle, number> = { winNow: 0, rebuild: 0, develop: 0, data: 0, traditional: 0, bigMarket: 0, smallMarket: 0 }
  for (const t of TEAMS) {
    const m = marketOf(t.id), plain = m === 'mid' ? 0.2 : 0.1
    for (const s of ['winNow', 'rebuild', 'develop', 'data', 'traditional'] as const) w[s] += plain
    if (m === 'big') w.bigMarket += 0.5
    if (m === 'small') w.smallMarket += 0.5
  }
  return w
}

function normalized(): Record<FrontStyle, MoveParams> {
  const w = styleWeights(), total = Object.values(w).reduce((a, b) => a + b, 0)
  const mean = (k: keyof MoveParams) => (Object.keys(RAW) as FrontStyle[]).reduce((s, st) => s + RAW[st][k] * w[st], 0) / total
  const out = {} as Record<FrontStyle, MoveParams>
  for (const st of Object.keys(RAW) as FrontStyle[]) {
    const p = { ...RAW[st] }
    for (const k of MULT) p[k] = RAW[st][k] / mean(k)
    for (const k of ADD) p[k] = RAW[st][k] - mean(k)
    out[st] = p
  }
  return out
}
export const FRONT_MOVE = normalized()

/** 그 구단 프런트의 승격·강등 기준값 */
export const moveOf = (world: World, teamId: string): MoveParams => FRONT_MOVE[frontOf(world, teamId).style]
