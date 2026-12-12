import { absDay } from './form'
import type { World } from './world'

/** 오늘부터 days일 뒤까지 내 선수의 부상 확률에 mult를 곱한다. */
export function addRisk(world: World, mult: number, days: number): void {
  const health = (world.me.health ??= {})
  health.risk = [...(health.risk ?? []), { mult, until: absDay(world) + days }]
}

/** 그날(dayIndex) 유효한 부상 확률 배수의 곱. 없으면 1. */
export function injuryRisk(world: World, day = world.dayIndex): number {
  const today = absDay(world, day)
  return (world.me.health?.risk ?? []).reduce((m, r) => r.until >= today ? m * r.mult : m, 1)
}
