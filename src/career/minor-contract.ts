import { MINOR_FA_SEASONS, SERVICE_DAYS_PER_YEAR } from './rules'
import type { World } from './world'

/** 첫 입단 기록은 재계약 때에도 보존한다. 기존 저장은 끝난 프로 시즌으로 추정한다. */
export function minorContractOf(world: World, id: string) {
  const st = world.status[id]
  if (st.minorContract) return st.minorContract
  const played = Math.max(0, st.proSeasons - Math.max(st.mlbSeasons, Math.floor(st.mlbDays / SERVICE_DAYS_PER_YEAR)))
  return st.minorContract = {
    entryYear: world.year - st.proSeasons,
    entryAge: Math.max(16, world.players[id].age - st.proSeasons),
    seasons: MINOR_FA_SEASONS, seasonsLeft: Math.max(0, MINOR_FA_SEASONS - played),
    bonusK: id === world.me.playerId ? world.me.entry.bonusK : 0,
  }
}

export function initializeMinorContracts(world: World): void {
  const forty = new Set(Object.values(world.forty).flat()), temps = new Set(world.intl?.temps)
  for (const id of Object.keys(world.players)) if (!temps.has(id) && !world.status[id].minorContract) {
    const c = minorContractOf(world, id)
    if (world.phase === 'season' && forty.has(id)) c.fortyYear = world.year
  }
}

export function renewMinorContract(world: World, id: string, seasons: number): void {
  const c = minorContractOf(world, id)
  c.seasons = seasons; c.seasonsLeft = seasons
  c.settledYear = world.phase === 'offseason' ? world.year : world.year - 1
  const deal = world.status[id].contract
  if (deal?.minor) deal.yearsLeft = seasons
}

/** 40인에 등록된 해는 보류 기간을 쓰지 않는다. 정산은 해마다 한 번만 한다. */
export function settleMinorContracts(world: World): void {
  const forty = new Set(Object.values(world.forty).flat())
  const free = new Set(world.freeAgents)
  for (const id of Object.keys(world.players)) {
    const c = minorContractOf(world, id)
    if (c.settledYear === world.year) continue
    if (!forty.has(id) && c.fortyYear !== world.year && !free.has(id)) {
      c.seasonsLeft = Math.max(0, c.seasonsLeft - 1)
      const deal = world.status[id].contract
      if (id !== world.me.playerId && deal?.minor) deal.yearsLeft = Math.max(0, deal.yearsLeft - 1)
    }
    c.settledYear = world.year
  }
}
