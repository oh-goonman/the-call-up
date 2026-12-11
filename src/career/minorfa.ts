import { MINOR_FA_SEASONS } from './rules'
import { offForty, type World } from './world'

export function minorFaEligible(world: World, id: string): boolean {
  const s = world.status[id]
  return offForty(world, id) && s.il === null && s.proSeasons - s.mlbSeasons >= MINOR_FA_SEASONS
}
