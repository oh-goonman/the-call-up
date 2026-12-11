import { RULE5_YEARS_OLD, RULE5_YEARS_YOUNG, RULE5_YOUNG_AGE } from './rules'
import { offForty, type World } from './world'

export function rule5Eligible(world: World, id: string): boolean {
  if (!offForty(world, id)) return false
  const n = world.status[id].proSeasons
  return n >= (world.players[id].age - n <= RULE5_YOUNG_AGE ? RULE5_YEARS_YOUNG : RULE5_YEARS_OLD)
}
