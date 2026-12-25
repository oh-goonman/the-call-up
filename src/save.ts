import { restoreLevels } from './career/level-stats'
import { SAVE_VERSION, emptyBat, emptyPitch, type StatLine, type World } from './career/world'
import { emptyField } from './sim/game'
import { myAgent } from './career/agents'
import { initializeMinorContracts } from './career/minor-contract'
import { fixNumbers } from './career/numbers'
import { OFFSEASON } from './career/rules'
import { buildSchedule } from './career/schedule'
import { createRng } from './sim/rng'
import { isObj } from './util'

export interface KeyValueStore { getItem(k: string): string | null; setItem(k: string, v: string): void | Promise<void>; removeItem(k: string): void | Promise<void> }
export const SAVE_KEY = 'baseball-career-save'
/** 저장 칸. 1번은 칸이 하나이던 때의 키를 그대로 써서 옛 저장이 이어진다 */
export const SAVE_KEYS = [SAVE_KEY, `${SAVE_KEY}-2`, `${SAVE_KEY}-3`]
const SLOT_KEY = 'baseball-career-slot'
export const SAVE_MESSAGES = {
  version: '호환되지 않는 저장 데이터입니다(다른 버전으로 만든 저장입니다).',
  invalid: '저장 데이터를 읽을 수 없습니다. 파일이 깨졌거나 이 게임의 저장이 아닙니다.',
  full: '저장 공간이 부족합니다. 파일로 내보내기를 이용해 주세요.',
}
type LoadResult = { ok: true; world: World } | { ok: false; reason: 'invalid' | 'version' }


/** 일정은 scheduleSeed로 다시 만들 수 있어 저장하지 않는다. */
export function toJson(world: World): string {
  const { schedule: _schedule, ...rest } = world
  void _schedule
  return JSON.stringify({ ...rest, columns, stats: sparseStats(world.stats), ...(world.lastStats && { lastStats: sparseStats(world.lastStats) }) })
}

// 열 이름은 한 번만 쓴다. 열 순서가 바뀌어도 파일 안의 순서로 읽는다.
const columns = { bat: Object.keys(emptyBat()), pitch: Object.keys(emptyPitch()), fld: Object.keys(emptyField()) }
function pack(line: Record<string, number>, keys: string[]): number[] | Record<string, number> {
  if (Object.keys(line).some(k => !keys.includes(k))) return line
  const values = keys.map(k => line[k] ?? 0)
  while (values.length && !values.at(-1)) values.pop()
  return values
}
function sparseStats(stats: Record<string, StatLine>) {
  return Object.fromEntries(Object.entries(stats).map(([id, s]) => [id, {
    ...s, bat: pack(s.bat, columns.bat), pitch: pack(s.pitch, columns.pitch),
    ...(s.fld && { fld: Object.fromEntries(Object.entries(s.fld).map(([pos, l]) => [pos, pack(l, columns.fld)])) }),
  }]))
}
function unpack<T extends object>(base: T, line: T, keys: string[]): T {
  return Object.assign(base, Array.isArray(line) ? Object.fromEntries(line.map((v, i) => [keys[i], v])) : line)
}
function fillStats(stats: Record<string, StatLine>, keys = columns): void {
  for (const s of Object.values(stats)) {
    s.bat = unpack(emptyBat(), s.bat, keys.bat); s.pitch = unpack(emptyPitch(), s.pitch, keys.pitch)
    if (s.fld) for (const pos of Object.keys(s.fld)) s.fld[pos] = unpack(emptyField(), s.fld[pos], keys.fld)
  }
}

/** 6주 비시즌으로 저장한 게임의 주 번호와 협상 마감을 20주로 옮긴다 */
function toWeekly(world: World): void {
  if (world.phase === 'offseason') world.offseasonWeek = [0, 1, 2, OFFSEASON.meetings, OFFSEASON.winter, OFFSEASON.camp][world.offseasonWeek] ?? 0
  for (const t of world.me.talks) if (t.deadlineWeek !== null) {
    t.deadlineWeek = t.kind === 'arbitration' ? OFFSEASON.camp : [0, 1, 2, ...OFFSEASON.faDue, OFFSEASON.weeks - 1][t.deadlineWeek] ?? t.deadlineWeek
  }
  world.offseasonWeeks = OFFSEASON.weeks
}

export function fromJson(text: string): LoadResult {
  let raw: unknown
  try { raw = JSON.parse(text) } catch { return { ok: false, reason: 'invalid' } }
  if (!isObj(raw) || typeof raw.version !== 'number') return { ok: false, reason: 'invalid' }
  if (raw.version !== SAVE_VERSION) return { ok: false, reason: 'version' }
  const { players, clubs, me, forty } = raw
  if (!isObj(players) || !isObj(clubs) || !isObj(me) || !isObj(forty) || !Array.isArray(raw.waivers) || !Array.isArray(raw.freeAgents) || !Array.isArray(me.talks) || !Array.isArray(me.payments) || !isObj(me.entry) || !Array.isArray(raw.draftOrder) || !Array.isArray(raw.extraPicks) || !Array.isArray(raw.cbtPenalty) || typeof raw.rngState !== 'number' || typeof raw.scheduleSeed !== 'number') return { ok: false, reason: 'invalid' }
  if (typeof me.playerId !== 'string' || !(me.playerId in players)) return { ok: false, reason: 'invalid' }
  const { status } = raw
  if (!isObj(status) || !Object.keys(players).every(id => { const s = status[id]; return isObj(s) && typeof s.proSeasons === 'number' })) return { ok: false, reason: 'invalid' }
  if (!Object.values(clubs).every(ids => Array.isArray(ids) && ids.every(id => typeof id === 'string' && id in players))) return { ok: false, reason: 'invalid' }
  // 일정은 재생성해도 원래 calendar 다음에 둬야 이어하기 전후의 키 순서까지 같다.
  const ordered = Object.fromEntries(Object.entries(raw).flatMap(([k, v]) => k === 'calendar' ? [[k, v], ['schedule', null]] : [[k, v]]))
  const world = ordered as unknown as World
  const keys = raw.columns as typeof columns | undefined
  delete ordered.columns
  if (isObj(raw.stats)) fillStats(world.stats, keys)
  if (isObj(raw.lastStats)) fillStats(world.lastStats!, keys)
  restoreLevels(world)
  initializeMinorContracts(world)
  if (world.offseasonWeeks !== OFFSEASON.weeks) toWeekly(world)
  if (world.me.chats) world.me.chats = world.me.chats.filter(c => !['meet.role', 'meet.plan'].includes(c.topic as string)) // 둘로 나뉘어 있던 옛 면담
  fixNumbers(world)
  const mine = world.players[world.me.playerId]
  if (mine.position === 'P') mine.armSlot ??= 'three' // 투구폼이 생기기 전 저장의 내 투수는 스리쿼터
  world.me.metTeam ??= world.me.teamId // 예전 저장은 지금 감독을 이미 만난 것으로 본다
  world.me.agent = { ...myAgent(0, world.me.agent.tier ?? 0), name: world.me.agent.name } // 에이전트를 고르던 저장도 지금 조건으로
  // 코치 찾아가기를 골라 둔 저장은 종합 훈련으로
  const swap = <T extends { kind: string } | null | undefined>(a: T): T => (a?.kind === 'coach' ? { kind: 'allround' } as T : a)
  if (world.me.offTraining) world.me.offTraining = swap(world.me.offTraining)
  if (world.me.routine) world.me.routine = { gameDay: swap(world.me.routine.gameDay), offDay: swap(world.me.routine.offDay) }
  if (world.agenda) world.agenda.action = swap(world.agenda.action)
  if ((world.me.pendingTrade?.sweet?.kind as string) === 'pick') world.me.pendingTrade = null // 지명권 트레이드를 없애기 전 저장
  world.schedule = buildSchedule(createRng(world.scheduleSeed), world.calendar, world.year)
  return { ok: true, world }
}

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const out = new Blob([bytes as BlobPart]).stream().pipeThrough(stream)
  return new Uint8Array(await new Response(out).arrayBuffer())
}

export async function compress(text: string): Promise<string> {
  const bytes = await pipe(new TextEncoder().encode(text), new CompressionStream('gzip'))
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000)) // 청크로 나눠 인자 수 한도를 피한다
  return btoa(bin)
}

export async function decompress(b64: string): Promise<string> {
  const bin = atob(b64)
  const bytes = Uint8Array.from(bin, c => c.charCodeAt(0))
  return new TextDecoder().decode(await pipe(bytes, new DecompressionStream('gzip')))
}

/** 지금 하고 있는(마지막으로 하던) 칸 */
export const currentSlot = (store: KeyValueStore): number => { const n = Number(store.getItem(SLOT_KEY)); return SAVE_KEYS[n] ? n : 0 }
export const useSlot = (store: KeyValueStore, slot: number): void => void store.setItem(SLOT_KEY, String(slot))

export async function saveWorld(store: KeyValueStore, world: World): Promise<void> {
  const key = SAVE_KEYS[currentSlot(store)] // 압축하는 동안 칸이 바뀔 수 있어 먼저 정한다
  const text = await compress(toJson(world))
  // 한도는 따로 두지 않고 저장소가 거절할 때 알린다
  try { await store.setItem(key, text) } catch { throw new Error(SAVE_MESSAGES.full) }
}

export async function loadWorld(store: KeyValueStore, slot = currentSlot(store)): Promise<LoadResult | null> {
  const text = store.getItem(SAVE_KEYS[slot])
  if (text === null) return null
  try { return fromJson(await decompress(text)) } catch { return { ok: false, reason: 'invalid' } }
}

export const hasSave = (store: KeyValueStore, slot = currentSlot(store)): boolean => store.getItem(SAVE_KEYS[slot]) !== null
/** 첫 번째 빈 칸. 다 찼으면 -1 */
export const freeSlot = (store: KeyValueStore): number => SAVE_KEYS.findIndex((_, i) => !hasSave(store, i))
/** 이어하기가 열 칸. 저장이 하나도 없으면 -1 */
export const lastSlot = (store: KeyValueStore): number => hasSave(store) ? currentSlot(store) : SAVE_KEYS.findIndex((_, i) => hasSave(store, i))
