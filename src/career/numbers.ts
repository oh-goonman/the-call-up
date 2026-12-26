import { hashSeed } from '../sim/rng'
import { clubKey, type World } from './world'

/** 영구 결번(재키 로빈슨). 누구도 쓰지 못한다 */
export const RETIRED_NUMBERS = [42]
export const MAX_NUMBER = 99
const usable = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= MAX_NUMBER && !RETIRED_NUMBERS.includes(n)

/**
 * 모든 클럽(구단×레벨)에서 번호가 없거나 겹치는 선수에게 번호를 준다. 멱등이고 월드 난수를 쓰지 않는다.
 * 내 선수가 우선이고 밀려나지 않는다. 그 클럽에 있던 선수가 새로 온 선수보다 앞선다.
 * 내 클럽이 바뀐 것을 발견하면, 예전에 그 클럽에서 고른 번호가 있으면 그 번호를 다시 쓰고, 없으면 번호를 고르도록 me.numberAsk를 세운다.
 */
export function fixNumbers(world: World): void {
  const { me, status } = world
  if (me.number !== undefined) { // 예전 저장: 착용식에서 정한 번호
    if (status[me.playerId].number === undefined && usable(me.number)) status[me.playerId].number = me.number
    delete me.number
  }
  const now = clubKey(me.teamId, me.level)
  if (me.numberClub !== now) {
    const back = me.numbers?.[now] // 이미 번호를 고른 클럽으로 돌아왔다(승격·강등을 오가거나 친정 복귀)
    if (usable(back)) { status[me.playerId].number = back; delete me.numberAsk }
    else if (me.numberClub !== undefined) me.numberAsk = 'moved'
    me.numberClub = now
  }
  for (const [key, ids] of Object.entries(world.clubs)) {
    const rank = (id: string) => (id === me.playerId ? 0 : status[id].numberClub === key ? 1 : 2)
    const taken = new Set<number>()
    for (const id of [...ids].sort((a, b) => rank(a) - rank(b))) {
      const s = status[id]
      let n = s.number
      if (!usable(n) || taken.has(n)) {
        n = id === me.playerId && usable(me.prefNumber) && !taken.has(me.prefNumber) ? me.prefNumber : undefined
        if (n === undefined) {
          n = hashSeed(world.seed, 'jersey', id) % MAX_NUMBER + 1
          while (!usable(n) || taken.has(n)) n = n % MAX_NUMBER + 1
        }
      }
      s.number = n; s.numberClub = key
      taken.add(n)
    }
  }
}

/** 지금 클럽에서 고른 번호를 기억한다 */
const remember = (world: World, n: number | undefined) => {
  if (usable(n)) (world.me.numbers ??= {})[clubKey(world.me.teamId, world.me.level)] = n
}

/** 화면에 보일 등번호. 내 선수는 번호를 정하기 전(착용식·이적 직후)에는 비운다 */
export const shownNumber = (world: World, id: string): number | undefined =>
  id === world.me.playerId && (world.me.debut || world.me.numberAsk) ? undefined : world.status[id].number

/** 내 클럽에서 번호를 쓰는 선수(번호 → 이름) */
export function numberOwners(world: World): Map<number, { id: string; name: string }> {
  const owners = new Map<number, { id: string; name: string }>()
  for (const id of world.clubs[clubKey(world.me.teamId, world.me.level)]) {
    const n = world.status[id].number
    if (n !== undefined) owners.set(n, { id, name: world.players[id].name })
  }
  return owners
}

/** 번호를 정한다. 쓸 수 없으면 이유를 돌려준다 */
export function setMyNumber(world: World, n: number): string | null {
  const me = world.me
  if (!me.numberAsk) return '번호를 고를 때가 아닙니다'
  if (RETIRED_NUMBERS.includes(n)) return `${n}번은 영구 결번입니다`
  if (!usable(n)) return '1~99 사이의 번호를 고르세요'
  const owner = numberOwners(world).get(n)
  if (owner && owner.id !== me.playerId) return `${n}번은 ${owner.name}이(가) 쓰고 있습니다`
  world.status[me.playerId].number = n
  me.prefNumber = n
  remember(world, n)
  delete me.numberAsk
  return null
}

/** 배정된 번호를 그대로 쓴다 */
export function keepMyNumber(world: World): void {
  world.me.prefNumber = world.status[world.me.playerId].number
  remember(world, world.me.prefNumber)
  delete world.me.numberAsk
}
