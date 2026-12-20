import { compress, decompress, fromJson, hasSave, loadWorld, saveWorld, currentSlot, freeSlot, lastSlot, useSlot, SAVE_KEY, SAVE_KEYS, SAVE_MESSAGES, toJson, type KeyValueStore } from '../src/save'
import { chooseTraining, currentItem, openDay, resolveItem, runDay } from '../src/career/agenda'
import { queueChat } from '../src/career/chat'
import { stepDay } from '../src/career/career'
import { playDay } from '../src/career/day'
import { ruleDecisions } from '../src/career/decisions'
import { SAVE_VERSION, type World } from '../src/career/world'
import { newWorld } from './career/fixtures'

class MemStore implements KeyValueStore {
  data = new Map<string, string>()
  getItem(k: string) { return this.data.get(k) ?? null }
  setItem(k: string, v: string) { this.data.set(k, v) }
  removeItem(k: string) { this.data.delete(k) }
}
const rest = { kind: 'rest' } as const
const days = async (w: World, n: number) => { for (let i = 0; i < n; i++) await stepDay(w, rest, ruleDecisions) }

test('(RF2) toJson → fromJson 왕복하면 players·clubs·stats·me가 같고 schedule이 같다', async () => {
  const w = newWorld(1)
  await days(w, 5)
  const r = fromJson(toJson(w))
  expect(r.ok).toBe(true)
  if (!r.ok) return
  expect(r.world.players).toEqual(w.players); expect(r.world.clubs).toEqual(w.clubs); expect(r.world.stats).toEqual(w.stats); expect(r.world.me).toEqual(w.me)
  expect(r.world.schedule).toEqual(w.schedule)
  expect(toJson(w)).not.toContain('"schedule"')
})
test('(RF2) 이어하기: 10일 진행 → 저장 → 불러오기 → 둘 다 10일 더 진행하면 완전히 같다', async () => {
  const a = newWorld(1)
  await days(a, 10)
  const store = new MemStore()
  await saveWorld(store, a)
  const loaded = await loadWorld(store)
  expect(loaded).not.toBeNull(); expect(loaded!.ok).toBe(true)
  const b = (loaded as { ok: true; world: World }).world
  await days(a, 10); await days(b, 10)
  expect(JSON.stringify(b)).toBe(JSON.stringify(a))
})
test('(RF2) 시즌을 끝까지 돌린 월드의 압축 저장 문자열이 2,000,000자 이하다(브라우저는 글자당 2바이트)', async () => {
  const w = newWorld(1)
  for (let d = 0; d < w.schedule.length; d++) playDay(w)
  const text = await compress(toJson(w))
  console.log(`저장 크기: JSON ${(toJson(w).length / 1e6).toFixed(2)}M자 → 압축 ${(text.length / 1e6).toFixed(2)}M자`)
  expect(text.length).toBeLessThanOrEqual(2_000_000)
  await saveWorld(new MemStore(), w) // 한도 검사를 통과한다
}, 120_000)
test('(RF2) 버전이 다르면 reason version, 깨진 문자열은 invalid', () => {
  const w = newWorld(1)
  const obj = JSON.parse(toJson(w))
  expect(fromJson(JSON.stringify({ ...obj, version: SAVE_VERSION + 1 }))).toEqual({ ok: false, reason: 'version' })
  expect(fromJson('{깨진')).toEqual({ ok: false, reason: 'invalid' })
  expect(fromJson('null')).toEqual({ ok: false, reason: 'invalid' })
  expect(fromJson('[]')).toEqual({ ok: false, reason: 'invalid' })
  for (const key of ['players', 'clubs', 'me', 'rngState', 'scheduleSeed']) {
    const { [key]: _drop, ...rest2 } = obj
    void _drop
    expect(fromJson(JSON.stringify(rest2)), key).toEqual({ ok: false, reason: 'invalid' })
  }
  expect(fromJson(JSON.stringify({ ...obj, me: { ...obj.me, playerId: 'nobody' } }))).toEqual({ ok: false, reason: 'invalid' })
  expect(SAVE_MESSAGES.version).toContain('호환'); expect(SAVE_MESSAGES.invalid.length).toBeGreaterThan(0)
})
test('me.talks가 없으면 invalid', () => {
  const obj = JSON.parse(toJson(newWorld(1)))
  delete obj.me.talks
  expect(fromJson(JSON.stringify(obj))).toEqual({ ok: false, reason: 'invalid' })
})
test('버전 6 저장은 호환 안 됨, me.payments가 배열이 아니면 invalid', () => {
  const obj = JSON.parse(toJson(newWorld(1)))
  expect(fromJson(JSON.stringify({ ...obj, version: 6 }))).toEqual({ ok: false, reason: 'version' })
  expect(fromJson(JSON.stringify({ ...obj, me: { ...obj.me, payments: undefined } }))).toEqual({ ok: false, reason: 'invalid' })
})
test('saveWorld: 한도 초과(가짜 store가 throw)면 한국어 Error', async () => {
  const store: KeyValueStore = { getItem: () => null, setItem: () => { throw new DOMException('quota', 'QuotaExceededError') }, removeItem: () => {} }
  await expect(saveWorld(store, newWorld(1))).rejects.toThrow('저장 공간이 부족합니다')
})
test('loadWorld: 저장 없으면 null, hasSave, 깨진 저장은 invalid', async () => {
  const store = new MemStore()
  expect(hasSave(store)).toBe(false); expect(await loadWorld(store)).toBeNull()
  await saveWorld(store, newWorld(1))
  expect(hasSave(store)).toBe(true); expect(store.getItem(SAVE_KEY)).not.toBeNull()
  store.setItem(SAVE_KEY, 'not-base64-gzip!!')
  expect(await loadWorld(store)).toEqual({ ok: false, reason: 'invalid' })
})
test('압축 왕복(한글·큰 문자열 포함)', async () => {
  const text = '한글 😀 '.repeat(50_000) + JSON.stringify({ a: [1, 2, 3] })
  const c = await compress(text)
  expect(c.length).toBeLessThan(text.length / 5); expect(c).toMatch(/^[A-Za-z0-9+/=]+$/)
  expect(await decompress(c)).toBe(text)
  expect(await decompress(await compress(''))).toBe('')
})
test('일정 중간 저장 → 불러오기 → 같은 결과로 이어짐', async () => {
  const reload = (w: World) => { const r = fromJson(toJson(w)); if (!r.ok) throw new Error(r.reason); return r.world }
  const a = newWorld(1)
  await openDay(a, ruleDecisions)
  resolveItem(a, currentItem(a)!.id, 'ok')
  await chooseTraining(a, { kind: 'batting' })
  const b = reload(a)
  expect(b.agenda).toEqual(JSON.parse(JSON.stringify(a.agenda)))
  await runDay(a, ruleDecisions); await runDay(b, ruleDecisions)
  expect(toJson(b)).toBe(toJson(a))
  const c = reload(a)
  await days(a, 3); await days(c, 3)
  expect(toJson(c)).toBe(toJson(a))
})
test('agenda 없는 저장 읽기', () => {
  const obj = JSON.parse(toJson(newWorld(1)))
  expect(obj.agenda).toBeUndefined()
  expect(fromJson(JSON.stringify(obj)).ok).toBe(true)
})
test('log 있는 저장 왕복', async () => {
  const w = newWorld(1)
  await days(w, 5)
  expect(w.me.log!.length).toBeGreaterThan(0)
  const r = fromJson(toJson(w))
  expect(r.ok && r.world.me.log).toEqual(w.me.log)
})
test('log 없는 예전 저장 읽기', async () => {
  const obj = JSON.parse(toJson(newWorld(1)))
  expect(obj.me.log).toBeUndefined()
  const r = fromJson(JSON.stringify(obj))
  if (!r.ok) throw new Error(r.reason)
  await days(r.world, 3)
  expect(r.world.me.log!.length).toBeGreaterThan(0)
})
test('chats·cool 있는 저장 왕복', () => {
  const w = newWorld(1)
  queueChat(w, 'usage.bench', '사실')
  w.me.posMark = { '3B': 40 }
  const r = fromJson(toJson(w))
  expect(r.ok && r.world.me).toEqual(w.me)
  expect(w.me.chats).toHaveLength(1)
})
test('chats·cool·posMark 없는 예전 저장 읽기', () => {
  const obj = JSON.parse(toJson(newWorld(1)))
  expect([obj.me.chats, obj.me.cool, obj.me.posMark]).toEqual([undefined, undefined, undefined])
  expect(fromJson(JSON.stringify(obj)).ok).toBe(true)
})

test('저장 칸 3개: 고른 칸에만 저장하고, 빈 칸과 마지막 칸을 찾는다', async () => {
  const m = new Map<string, string>()
  const store: KeyValueStore = { getItem: k => m.get(k) ?? null, setItem: (k, v) => { m.set(k, v) }, removeItem: k => { m.delete(k) } }
  expect([currentSlot(store), freeSlot(store), lastSlot(store)]).toEqual([0, 0, -1])
  await saveWorld(store, newWorld(1))
  useSlot(store, freeSlot(store))
  await saveWorld(store, newWorld(2))
  expect([currentSlot(store), freeSlot(store), lastSlot(store)]).toEqual([1, 2, 1])
  const seed = async (n?: number) => { const r = await loadWorld(store, n); return r?.ok ? r.world.seed : null }
  expect([await seed(0), await seed(), await seed(2)]).toEqual([1, 2, null])
  store.removeItem(SAVE_KEYS[1])
  expect(lastSlot(store)).toBe(0)
  for (const k of SAVE_KEYS) store.setItem(k, 'x')
  expect(freeSlot(store)).toBe(-1)
})
