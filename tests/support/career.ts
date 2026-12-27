import { EXTRA_SLOTS, HITTER_SLOTS, PITCHER_COUNT } from '../../src/career/rules'
import type { Decisions } from '../../src/career/decisions'
import type { CareerEvent } from '../../src/career/events'
import { advanceWeek } from '../../src/career/offseason'
import { respondAfl } from '../../src/career/afl'
import { respondIntl } from '../../src/career/intl/offseason'
import { clubKey, createWorld, type GameEntry, type World } from '../../src/career/world'
import type { MyPlayerInput } from '../../src/career/generate'

export const hitterInput: MyPlayerInput = {
  name: '김테스트', position: 'SS', nationality: 'KOR', age: 19, heightCm: 180, weightKg: 80, bats: 'R', throws: 'R',
  batStyles: { s1: 'contact', s2: 'speed', s3: 'calm' }, pitchStyles: null,
}
export const pitcherInput: MyPlayerInput = {
  ...hitterInput, name: '박투수', position: 'P', pitchStyles: { s1: 'power', s2: 'aggressive', s3: 'strikeout' },
}

// 월드 생성은 선수 약 4,700명을 만들어 느리다. 같은 입력은 한 번만 만들고 JSON 복사본을 돌려준다.
const cache = new Map<string, string>()
export function newWorld(seed = 1, patch: Partial<MyPlayerInput> = {}): World {
  const me = { ...hitterInput, ...patch }
  const key = `${seed}|${JSON.stringify(me)}`
  let json = cache.get(key)
  if (!json) { json = JSON.stringify(createWorld({ seed, me })); cache.set(key, json) }
  return JSON.parse(json) as World
}

/** 지금 클럽에서 n경기를 뛴 기록을 만든다(승격·강등 조건용) */
export function playedLog(w: World, n: number, patch: Partial<GameEntry> = {}): void {
  w.me.log = Array.from({ length: n }, (_, d) => ({
    y: w.year, d, club: clubKey(w.me.teamId, w.me.level), played: true, started: true, slot: 1, role: null, bat: null, pitch: null, ...patch,
  }))
}

/** 윗 레벨에도 뛸 자리가 있는 선수로 만든다(승격 테스트용) */
export function strongMe(w: World): World {
  const p = w.players[w.me.playerId]
  for (const r of [p.bat, p.pitch]) if (r) for (const k of Object.keys(r)) (r as unknown as Record<string, number>)[k] = 70
  return w
}

/** 비시즌 한 주. 국가대표 발탁이나 가을 리그 초청이 오면 거절하고 그 주를 마저 진행한다. */
export async function nextWeek(w: World, d: Decisions): Promise<CareerEvent[]> {
  const wk = w.offseasonWeek, events = await advanceWeek(w, d)
  if (w.afl) respondAfl(w, false)
  else if (w.intl) respondIntl(w, false)
  else return events
  if (w.offseasonWeek !== wk) return events // 주를 넘긴 뒤에 뜬 초대는 답만 한다(주는 한 번에 한 주)
  return advanceWeek(w, d)
}

/** 레벨별 클럽 정원과 그중 투수 */
export const clubSize = (level: keyof typeof EXTRA_SLOTS): number => HITTER_SLOTS.length + PITCHER_COUNT + EXTRA_SLOTS[level].hit + EXTRA_SLOTS[level].pit
export const clubPitchers = (level: keyof typeof EXTRA_SLOTS): number => PITCHER_COUNT + EXTRA_SLOTS[level].pit

/** 선수의 능력치를 모두 v로(타격·투구 양쪽) */
export function setAllRatings(w: World, id: string, v: number): void {
  const p = w.players[id]
  for (const r of [p.bat, p.pitch ?? {}] as Record<string, number>[]) for (const k of Object.keys(r)) r[k] = v
}
/** 선수의 능력치를 포지션에 맞는 쪽(투수는 투구, 야수는 타격)만 v로 */
export function setRatings(w: World, id: string, v: number): void {
  const p = w.players[id], o = (p.position === 'P' ? p.pitch : p.bat) as unknown as Record<string, number>
  for (const k of Object.keys(o)) o[k] = v
}

/** 하루를 쉬는 행동 */
export const REST = { kind: 'rest' } as const
