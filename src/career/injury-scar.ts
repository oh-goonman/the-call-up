import { createRng, hashSeed } from '../sim/rng'
import { INJURY_FX } from './status'
import { absDay } from './form'
import type { InjurySpec, Rating, World } from './world'

/**
 * 큰 부상(41일 이상)이 낫고 난 뒤 남는 후유증. 던지는 팔은 구속·구위를, 하체는 주력을, 타자의 어깨·손목은 송구를 조금 깎는다.
 * 깎는 방식은 성장 계산의 진행값(prog)에서 빼는 것이라 다음 성장 주에 능력치가 1점쯤 내려간다. 월드 RNG를 쓰지 않는다.
 * 돌려주는 값은 깎인 능력치(없으면 null).
 */
const ODDS: Partial<Record<string, number>> = { elbow: 0.5, shoulder: 0.5, forearm: 0.3, knee: 0.6, leg: 0.4, ankle: 0.3 }
export const RATING_KO: Partial<Record<Rating, string>> = { velocity: '구속', stuff: '구위', speed: '주력', arm: '송구' }

export function scarOf(world: World, id: string, spec: InjurySpec): Rating | null {
  if (!INJURY_FX.scar || spec.severity !== 'major' || !spec.part) return null
  const p = world.players[id], pitcher = p.position === 'P', part = spec.part
  const rng = createRng(hashSeed(world.seed, 'scar', id, world.year, absDay(world)))
  if (rng.next() >= (ODDS[part] ?? 0)) return null
  const hit = (key: Rating, amount: number): Rating => { const prog = (world.status[id].prog ??= {}); prog[key] = (prog[key] ?? 0) - amount; return key }
  const amount = 0.8 + rng.next() * 0.8
  if (part === 'elbow' || part === 'shoulder' || part === 'forearm') {
    if (pitcher) return hit(part === 'forearm' ? 'stuff' : rng.next() < 0.7 ? 'velocity' : 'stuff', amount)
    return part === 'forearm' ? null : hit('arm', amount)
  }
  if (part === 'knee' || part === 'leg' || part === 'ankle') return pitcher ? null : hit('speed', amount)
  return null
}
