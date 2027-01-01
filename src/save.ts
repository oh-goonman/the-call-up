import { packDist, packRows, unpackDist, unpackRows } from './save-columns'
import { HISTORY, migrateCareer, rememberSeason, type Archive } from './career/archive'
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

export interface KeyValueStore { replace?: import('./ui/store').Backend['replace']; archive?: import('./ui/store').Backend; getItem(k: string): string | null; setItem(k: string, v: string): void | Promise<void>; removeItem(k: string): void | Promise<void> }
export const SAVE_KEY = 'baseball-career-save'
/** 저장 칸. 1번은 칸이 하나이던 때의 키를 그대로 써서 옛 저장이 이어진다 */
export const SAVE_KEYS = [SAVE_KEY, `${SAVE_KEY}-2`, `${SAVE_KEY}-3`]
/** 관리자 모드의 게임. 처음 화면의 칸에는 보이지 않는다 */
export const ADMIN_SLOTS = { hitter: SAVE_KEYS.length, pitcher: SAVE_KEYS.length + 1 }
export const ALL_KEYS = [...SAVE_KEYS, `${SAVE_KEY}-admin-hitter`, `${SAVE_KEY}-admin-pitcher`]
const SLOT_KEY = 'baseball-career-slot'
const LAST_KEY = 'baseball-career-last' // 마지막으로 한 일반 칸
export const SAVE_MESSAGES = {
  version: '호환되지 않는 저장 데이터입니다(다른 버전으로 만든 저장입니다).',
  invalid: '저장 데이터를 읽을 수 없습니다. 파일이 깨졌거나 이 게임의 저장이 아닙니다.',
  full: '저장 공간이 부족합니다. 파일로 내보내기를 이용해 주세요.',
}
type LoadResult = { ok: true; world: World } | { ok: false; reason: 'invalid' | 'version' }


/** 일정은 scheduleSeed로 다시 만들 수 있어 저장하지 않는다. */
export function toJson(world: World): string {
  const { schedule: _schedule, recentYears: _recent, pendingYears: _pending, ...rest } = world
  // 각 사전의 삽입 순서도 복원한다. 순서가 같을 때는 선수 번호를 반복하지 않는다.
  const ids = Object.keys(world.players), index = new Map(ids.map((id, i) => [id, i]))
  const order = Object.keys(world.stats)
  const rows = (data: Record<string, unknown>) => {
    const keys = Object.keys(data)
    return [keys.length === order.length && keys.every((k, i) => order[i] === k) ? null : keys.map(k => index.get(k) ?? k), Object.values(data)]
  }
  const records = {
    statOrder: order.map(k => index.get(k) ?? k), stats: Object.values(sparseStats(world.stats)),
    played: world.played && rows(world.played), short: world.short && rows(world.short), history: world.history && rows(world.history),
  }
  // 첫 출전부터 기록과 함께 선수·상태를 열 단위로 묶는다. 무작위 선수 ID는 한 번만 쓴다.
  const players = world.played && packRows(Object.values(world.players))
  const packed = players ? {
    players, distBytes: packDist(players),
    status: packRows(ids.map(id => world.status[id])),
    stats: packRows(records.stats),
    openingTeam: world.openingTeam && rows(world.openingTeam),
  } : {}
  // 리그 선수도 열 단위로 묶는다(국가대표 후보, 수백 명)
  const leagueRows = world.leagues && packRows(world.leagues)
  const leagues = leagueRows && { leagues: leagueRows, leagueDist: packDist(leagueRows) }
  return JSON.stringify({ ...rest, columns, ...records, ...packed, ...leagues, ...(world.lastStats && { lastStats: sparseStats(world.lastStats) }) })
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
  try { return decodeWorld(text) } catch { return { ok: false, reason: 'invalid' } }
}

function decodeWorld(text: string): LoadResult {
  const raw: unknown = JSON.parse(text)
  if (!isObj(raw) || typeof raw.version !== 'number') return { ok: false, reason: 'invalid' }
  if (raw.version !== SAVE_VERSION) return { ok: false, reason: 'version' }
  if (isObj(raw.leagues) && Array.isArray(raw.leagues.layouts)) {
    const table = raw.leagues as ReturnType<typeof packRows>
    if (typeof raw.leagueDist === 'string') unpackDist(table, raw.leagueDist)
    raw.leagues = unpackRows(table)
  }
  delete raw.leagueDist
  const packed = isObj(raw.players) && Array.isArray(raw.players.layouts)
  if (packed) {
    const table = raw.players as ReturnType<typeof packRows>
    if (typeof raw.distBytes === 'string') unpackDist(table, raw.distBytes)
    delete raw.distBytes
    const rows = unpackRows(table)
    const status = unpackRows(raw.status as ReturnType<typeof packRows>)
    raw.players = Object.fromEntries(rows.map(p => [p.id, p]))
    raw.status = Object.fromEntries(rows.map((p, i) => [p.id, status[i]]))
    raw.stats = unpackRows(raw.stats as ReturnType<typeof packRows>)
  }
  const { players, clubs, me, forty } = raw
  if (!isObj(players) || !isObj(clubs) || !isObj(me) || !isObj(forty) || !Array.isArray(raw.waivers) || !Array.isArray(raw.freeAgents) || !Array.isArray(me.talks) || !Array.isArray(me.payments) || !isObj(me.entry) || !Array.isArray(raw.draftOrder) || !Array.isArray(raw.extraPicks) || !Array.isArray(raw.cbtPenalty) || typeof raw.rngState !== 'number' || typeof raw.scheduleSeed !== 'number') return { ok: false, reason: 'invalid' }
  if (typeof me.playerId !== 'string' || !(me.playerId in players)) return { ok: false, reason: 'invalid' }
  const { status } = raw
  if (!isObj(status) || !Object.keys(players).every(id => { const s = status[id]; return isObj(s) && typeof s.proSeasons === 'number' })) return { ok: false, reason: 'invalid' }
  if (!Object.values(clubs).every(ids => Array.isArray(ids) && ids.every(id => typeof id === 'string' && id in players))) return { ok: false, reason: 'invalid' }
  // 일정은 재생성해도 원래 calendar 다음에 둬야 이어하기 전후의 키 순서까지 같다.
  const ordered = Object.fromEntries(Object.entries(raw).flatMap(([k, v]) => k === 'calendar' ? [[k, v], ['schedule', null]] : [[k, v]]))
  const world = ordered as unknown as World
  if (Array.isArray(raw.statOrder)) {
    const ids = Object.keys(players), key = (i: string | number) => typeof i === 'number' ? ids[i] : i
    const order = raw.statOrder.map(key)
    const restore = (keys: string[], values: unknown[]) => Object.fromEntries(keys.map((id, i) => [id, values[i]]))
    ordered.stats = restore(order, raw.stats as unknown[])
    for (const name of ['played', 'short', 'history', 'openingTeam']) {
      const pair = raw[name]
      if (Array.isArray(pair)) ordered[name] = restore(pair[0]?.map(key) ?? order, pair[1])
    }
    delete ordered.statOrder
  }
  const keys = raw.columns as typeof columns | undefined
  delete ordered.columns
  if (isObj(ordered.stats)) fillStats(world.stats, keys)
  if (isObj(raw.lastStats)) fillStats(world.lastStats!, keys)
  restoreLevels(world)
  migrateCareer(world)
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
export const currentSlot = (store: KeyValueStore): number => { const n = Number(store.getItem(SLOT_KEY)); return ALL_KEYS[n] ? n : 0 }
export const inAdmin = (store: KeyValueStore): boolean => currentSlot(store) >= SAVE_KEYS.length
export function useSlot(store: KeyValueStore, slot: number): void {
  // 관리자 게임에 들어가기 전의 칸을 적어 둔다(기록이 없는 예전 저장의 이어하기)
  if (!SAVE_KEYS[slot] && store.getItem(LAST_KEY) === null && !inAdmin(store)) void store.setItem(LAST_KEY, String(currentSlot(store)))
  void store.setItem(SLOT_KEY, String(slot))
  if (SAVE_KEYS[slot]) void store.setItem(LAST_KEY, String(slot))
}

const yearKey = (key: string, year: number) => `${key}-archive-${year}`

async function readYear(text: string, year: number): Promise<Archive> {
  const a: Archive = JSON.parse(await decompress(text))
  if (a.year !== year || !isObj(a.players) || !isObj(a.lines) || !isObj(a.lg)) throw Error(SAVE_MESSAGES.invalid)
  for (const [id, rows] of Object.entries(a.lines)) {
    if (!a.players[id] || !Array.isArray(rows) || !rows.every(r => r.stat?.bat && r.stat.pitch && typeof r.stat.g === 'number')) throw Error(SAVE_MESSAGES.invalid)
  }
  return a
}

/** 칸을 교체할 때 이전 커리어와 실패한 저장의 보관 키까지 정리한다. */
export async function clearArchives(store: KeyValueStore, slot: number): Promise<void> {
  const db = store.archive
  if (db) for (const k of await db.keys?.() ?? []) if (String(k).startsWith(ALL_KEYS[slot] + '-archive-')) await db.delete(String(k))
}

export async function saveWorld(store: KeyValueStore, world: World): Promise<void> {
  const key = ALL_KEYS[currentSlot(store)], db = store.archive
  try {
    const pending = Object.values(world.pendingYears ?? {})
    let archiveYear = world.archiveYear
    if (db) for (const a of pending) {
      await db.put(yearKey(key, a.year), await compress(JSON.stringify(a)))
      archiveYear = Math.max(archiveYear ?? 0, a.year)
    }
    const main = db && archiveYear ? { ...world, history: undefined, archiveYear } : { ...world, archiveYear: undefined }
    await store.setItem(key, await compress(toJson(main)))
    if (archiveYear) world.archiveYear = archiveYear
    for (const a of pending) delete world.pendingYears![a.year]
    if (pending.length && !Object.keys(world.pendingYears!).length) delete world.pendingYears
  } catch { throw new Error(SAVE_MESSAGES.full) }
}

export async function loadWorld(store: KeyValueStore, slot = currentSlot(store)): Promise<LoadResult | null> {
  const key = ALL_KEYS[slot], text = store.getItem(key)
  if (text === null) return null
  try {
    const r = fromJson(await decompress(text))
    if (r.ok && store.archive && r.world.archiveYear) {
      const w = r.world, recent: Archive[] = []
      for (let year = w.year - HISTORY; year < w.year && year <= r.world.archiveYear; year++) {
        const data = await store.archive.get(yearKey(key, year))
        if (data) recent.push(await readYear(data, year))
      }
      w.recentYears = recent
      for (const a of recent) rememberSeason(w, a)
    }
    return r
  } catch { return { ok: false, reason: 'invalid' } }
}

/** 기록실은 연도만 먼저 보여 주고 고른 해의 원본만 읽는다. */
export async function archiveYears(store: KeyValueStore, w: World): Promise<number[]> {
  const key = ALL_KEYS[currentSlot(store)], db = store.archive
  const years = new Set([...w.recentYears ?? [], ...Object.values(w.pendingYears ?? {})].map(a => a.year))
  for (const k of await db?.keys?.() ?? []) if (String(k).startsWith(key + '-archive-')) {
    const year = Number(String(k).split('-').at(-1))
    if (year <= (w.archiveYear ?? 0)) years.add(year)
  }
  return [...years].sort((a, b) => b - a)
}

/** 최근 기록과 아직 쓰지 않은 원본부터 찾는다. */
export async function archiveAt(store: KeyValueStore, w: World, year: number, key = ALL_KEYS[currentSlot(store)]): Promise<Archive> {
  const cached = w.pendingYears?.[year] ?? w.recentYears?.find(a => a.year === year)
  if (cached) return cached
  const data = await store.archive?.get(yearKey(key, year))
  if (!data) throw Error(SAVE_MESSAGES.invalid)
  return readYear(data, year)
}

/** 오래된 시즌은 한 해씩 읽고 버린다. */
export async function* archiveSeasons(store: KeyValueStore, w: World): AsyncGenerator<Archive> {
  const key = ALL_KEYS[currentSlot(store)]
  for (const year of await archiveYears(store, w)) yield await archiveAt(store, w, year, key)
}

/** 가져온 파일은 기존 보관소와 본 저장까지 한 트랜잭션으로 교체한다. */
export async function replaceGame(store: KeyValueStore, slot: number, w: World): Promise<void> {
  const key = ALL_KEYS[slot], years = new Map<string, string>()
  if (store.archive) for (const a of Object.values(w.pendingYears ?? {})) {
    years.set(yearKey(key, a.year), await compress(JSON.stringify(a)))
    w.archiveYear = Math.max(w.archiveYear ?? 0, a.year)
  }
  const main = await compress(toJson(w.archiveYear ? { ...w, history: undefined } : w))
  if (store.replace) await store.replace(key, main, years)
  else {
    await clearArchives(store, slot)
    for (const [k, v] of years) await store.archive?.put(k, v)
    await store.setItem(key, main)
  }
  delete w.pendingYears
}

/** 파일 하나로 옮길 수 있도록 원본은 시즌마다 따로 압축한다. */
export async function exportGame(store: KeyValueStore, w: World): Promise<string> {
  const years: Record<number, string> = {}
  for await (const a of archiveSeasons(store, w)) years[a.year] = await compress(JSON.stringify(a))
  return JSON.stringify({ main: JSON.parse(toJson(w)), years })
}

/** 옛 단일 월드 파일도 받는다. 전체 검증을 마친 뒤에만 칸을 교체한다. */
export async function importGame(text: string): Promise<LoadResult> {
  try {
    const file = JSON.parse(text)
    if (!file?.main) return fromJson(text)
    const r = fromJson(JSON.stringify(file.main))
    if (!r.ok) return r
    const w = r.world
    delete w.archiveYear
    const pending = w.pendingYears ??= {}
    for (const [year, data] of Object.entries(file.years)) {
      if (typeof data !== 'string' || !Number.isInteger(+year) || +year >= w.year) throw Error()
      pending[+year] = await readYear(data, +year)
    }
    w.recentYears = Object.values(pending).filter(a => a.year >= w.year - HISTORY)
    if (!w.history) for (const a of w.recentYears) rememberSeason(w, a)
    return r
  } catch { return { ok: false, reason: 'invalid' } }
}

export const hasSave = (store: KeyValueStore, slot = currentSlot(store)): boolean => store.getItem(ALL_KEYS[slot]) !== null
/** 첫 번째 빈 칸. 다 찼으면 -1 */
export const freeSlot = (store: KeyValueStore): number => SAVE_KEYS.findIndex((_, i) => !hasSave(store, i))
/** 이어하기가 열 칸. 저장이 하나도 없으면 -1 */
export const lastSlot = (store: KeyValueStore): number => {
  const n = Number(store.getItem(LAST_KEY) ?? currentSlot(store))
  return SAVE_KEYS[n] && hasSave(store, n) ? n : SAVE_KEYS.findIndex((_, i) => hasSave(store, i))
}
