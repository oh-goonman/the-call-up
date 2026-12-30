import type { Player } from './types'
import { isObj } from '../util'

/** 클로저·셋업맨·중간계투·원포인트·스윙맨·롱릴리프·오프너·추격조·패전조 */
export type PenRole = 'closer' | 'setup' | 'middle' | 'oneout' | 'swing' | 'long' | 'opener' | 'chase' | 'mopup'

export type GamePlan = {
  stealAggression: number
  buntPolicy: 'none' | 'lateClose' | 'aggressive'
  buntBatterIds: string[]
  hitAndRunAggression: number
  starterPitchLimit: number
  starterRunLimit: number
  closerId: string | null
  setupIds: string[]
  longReliefIds: string[]
  bullpenOrder: string[]
  roles?: Record<string, PenRole>   // 불펜 투수의 주간 보직. 없으면 위 목록으로만 고른다
  era?: 'classic' | 'specialist' | 'analytic'   // 감독의 투수 기용 성향: 선발을 끌고 가는 정도가 다르다
  benchEra?: 'classic' | 'specialist' | 'analytic'   // 감독의 벤치 활용 성향. 있으면 대타·대주자·대수비를 성향 기준으로 정한다
  openerId?: string                 // 오늘 선발 자리에서 한 이닝만 던지는 투수
  // ---- 육성 방침(아래 넷은 정규시즌 클럽 경기에서만 붙는다) ----
  noBunt?: string[]                 // 번트를 시키지 않는 타자
  hold?: string[]                   // 대타·대주자·대수비로 바꾸지 않는 타자
  runnerSteal?: Record<string, number>   // 주자별 도루 적극성(없으면 stealAggression)
  devCap?: { id: string; pitches: number }   // 키우는 선발의 투구 수 상한
  pinch: {
    fromInning: number
    maxRunDiff: number
    hitterIds: string[]
    runnerIds: string[]
    defenseSubs: { outId: string; inId: string }[]
  }
}

export type PlanRoster = { lineupIds: string[]; benchIds: string[]; availableRelieverIds: string[] }

export function defaultPlan(roster: PlanRoster, players: Map<string, Player>): GamePlan {
  const get = (id: string) => players.get(id)!
  const relievers = [...roster.availableRelieverIds]
    .sort((a, b) => (get(b).pitch!.stuff + get(b).pitch!.control) - (get(a).pitch!.stuff + get(a).pitch!.control))
  const closerId = relievers[0] ?? null
  const last = relievers.at(-1)
  const bench = [...roster.benchIds]
  return {
    stealAggression: 40,
    buntPolicy: 'lateClose',
    buntBatterIds: [],
    hitAndRunAggression: 30,
    starterPitchLimit: 86,
    starterRunLimit: 5,
    closerId,
    setupIds: relievers.slice(1, 3),
    longReliefIds: last && last !== closerId ? [last] : [],
    bullpenOrder: relievers,
    pinch: {
      fromInning: 7,
      maxRunDiff: 3,
      hitterIds: bench.sort((a, b) => (get(b).bat.contact + get(b).bat.power) - (get(a).bat.contact + get(a).bat.power)),
      runnerIds: [...roster.benchIds].sort((a, b) => get(b).bat.speed - get(a).bat.speed).slice(0, 1),
      defenseSubs: [],
    },
  }
}

const intIn = (x: unknown, lo: number, hi: number) => Number.isInteger(x) && (x as number) >= lo && (x as number) <= hi
const idsIn = (x: unknown, allowed: string[]): x is string[] =>
  Array.isArray(x) && x.every(v => typeof v === 'string' && allowed.includes(v)) && new Set(x).size === x.length

/** LLM이 만든 계획도 이걸 통과해야 쓴다. 하나라도 어기면 null */
export function validatePlan(raw: unknown, roster: PlanRoster): GamePlan | null {
  if (!isObj(raw) || !isObj(raw.pinch)) return null
  const p = raw, pinch = raw.pinch
  const rel = roster.availableRelieverIds
  const ok =
    intIn(p.stealAggression, 0, 100) &&
    intIn(p.hitAndRunAggression, 0, 100) &&
    (p.buntPolicy === 'none' || p.buntPolicy === 'lateClose' || p.buntPolicy === 'aggressive') &&
    idsIn(p.buntBatterIds, roster.lineupIds) &&
    intIn(p.starterPitchLimit, 60, 130) &&
    intIn(p.starterRunLimit, 1, 8) &&
    (p.closerId === null || (typeof p.closerId === 'string' && rel.includes(p.closerId))) &&
    idsIn(p.setupIds, rel) &&
    idsIn(p.longReliefIds, rel) &&
    idsIn(p.bullpenOrder, rel) &&
    !(p.closerId && ((p.setupIds as string[]).includes(p.closerId) || (p.longReliefIds as string[]).includes(p.closerId))) &&
    intIn(pinch.fromInning, 1, 9) &&
    intIn(pinch.maxRunDiff, 0, 10) &&
    idsIn(pinch.hitterIds, roster.benchIds) &&
    idsIn(pinch.runnerIds, roster.benchIds) &&
    Array.isArray(pinch.defenseSubs) &&
    pinch.defenseSubs.every(s => isObj(s) && typeof s.outId === 'string' && roster.lineupIds.includes(s.outId)
      && typeof s.inId === 'string' && roster.benchIds.includes(s.inId)) &&
    new Set((pinch.defenseSubs as { inId: string }[]).map(s => s.inId)).size === pinch.defenseSubs.length
  return ok ? (raw as GamePlan) : null
}
