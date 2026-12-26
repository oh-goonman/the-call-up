import { adjustTrust, npcOf } from '../npc/state'
import { COACH_TRUST } from './rules'
import type { DayReport } from './day'
import { myRatings, type World } from './world'

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x))

/**
 * 하루치 노력을 남긴다(하루 끝, 내 선수). 휴식 말고 훈련을 고른 날, 다쳐서 쉰 날, 휴식을 고르고 경기에 빠진 날(경기 없는 날 포함)이 '한 날'이다.
 * 경기에 나가면서 훈련만 거른 날은 '안 한 날'이다. 휴식 판정(restDay)을 지우기 전에 부른다.
 */
export function logEffort(world: World, report: DayReport | null): void {
  const st = world.status[world.me.playerId]
  const rested = st.restDay !== undefined && (report === null || st.restDay === report.dayIndex)
  const sat = report !== null && ![report.myGame, report.myGame2].some(g => g?.played)
  const did = !rested || !!st.injury || st.il !== null || sat
  world.me.effort = ((world.me.effort ?? '') + (did ? '1' : '0')).slice(-COACH_TRUST.window)
}

/** 올 시즌 능력치가 오른 정도(능력치 평균 증가). 지난 시즌 기록의 능력치, 첫 해에는 입단 때와 견준다 */
export function seasonGrowth(world: World): number {
  const now = myRatings(world), keys = Object.keys(now) as (keyof typeof now)[]
  const before = world.me.seasons.filter(s => s.year < world.year && s.ratings).at(-1)?.ratings ?? world.me.startRatings
  if (!before || !keys.length) return 0
  return keys.reduce((a, k) => a + (now[k]! - (before[k] ?? now[k]!)), 0) / keys.length
}

/** 코치가 갖게 되는 신뢰: 최근 노력(훈련한 날의 비율)과 올 시즌 성장 */
export function coachTarget(world: World): number | null {
  const log = world.me.effort ?? ''
  if (log.length < COACH_TRUST.minDays) return null
  const effort = [...log].filter(c => c === '1').length / log.length
  const growth = clamp(seasonGrowth(world) / COACH_TRUST.growthScale, -1 / 3, 1)
  return clamp(COACH_TRUST.base + COACH_TRUST.effort * effort + COACH_TRUST.growth * growth, 0, 100)
}

/** 주 1회: 코치 신뢰를 목표값 쪽으로 조금 당긴다. 말로 얻은 신뢰가 목표+slack을 넘으면 더 빨리 내려온다 */
export function followCoach(world: World): void {
  const target = coachTarget(world)
  if (target === null) return
  const trust = npcOf(world, 'coach').trust, gap = target - trust
  const step = trust > target + COACH_TRUST.slack ? COACH_TRUST.overStep : COACH_TRUST.step
  adjustTrust(world, 'coach', clamp(gap * COACH_TRUST.pull, -step, step))
}
