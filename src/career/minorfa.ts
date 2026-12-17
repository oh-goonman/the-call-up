import { LEVELS } from '../data/teams'
import { hashSeed } from '../sim/rng'
import { minorContractOf, renewMinorContract } from './minor-contract'
import { MINOR_FA_MOVE_PCT } from './rules'
import { clubKey, offForty, type World } from './world'

export function minorFaEligible(world: World, id: string): boolean {
  const s = world.status[id]
  return offForty(world, id) && s.il === null && minorContractOf(world, id).seasonsLeft === 0 && (!s.contract?.minor || s.contract.yearsLeft <= 0)
}

/** 같은 (레벨, 포지션) 대상자 일부가 서로의 자리를 한 칸씩 돌려 팀을 옮긴다. 내 선수는 뺀다. */
export function runMinorFa(world: World): { moved: number } {
  const groups = new Map<string, { id: string; club: string }[]>()
  for (const level of LEVELS) for (const t of world.draftOrder) {
    const club = clubKey(t, level)
    for (const id of world.clubs[club]) {
      if (id === world.me.playerId || !minorFaEligible(world, id)) continue
      const key = `${level}:${world.players[id].position}`
      if (!groups.has(key)) groups.set(key, [])
      groups.get(key)!.push({ id, club })
    }
  }
  const order = (id: string) => hashSeed(world.seed, 'minorFa', world.year, id)
  let moved = 0
  for (const group of groups.values()) {
    const picked = group.sort((a, b) => order(a.id) - order(b.id)).slice(0, Math.floor(group.length * MINOR_FA_MOVE_PCT))
    const slots = picked.map(x => world.clubs[x.club].indexOf(x.id))
    picked.forEach((x, i) => {
      const next = (i + 1) % picked.length, to = picked[next].club
      world.clubs[to][slots[next]] = x.id
      if (to.split(':')[0] === x.club.split(':')[0]) return
      world.status[x.id].contract = null; moved++
    })
    for (const x of group) renewMinorContract(world, x.id, 1)
  }
  return { moved }
}
