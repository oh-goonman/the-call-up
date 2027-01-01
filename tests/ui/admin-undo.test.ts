import { expect, test } from 'vitest'
import { runAdmin } from '../../src/career/admin'
import { ruleDecisions as D } from '../../src/career/decisions'
import { ADMIN_SLOTS, exportGame, inAdmin, lastSlot, SAVE_KEYS, loadWorld, saveWorld, toJson, useSlot, type KeyValueStore } from '../../src/save'
import { dropUndo, prepareUndo, readUndo, restoreUndo } from '../../src/ui/admin-undo'
import { bigStore, type Backend } from '../../src/ui/store'
import { newWorld } from '../support/career'

const mem = async (): Promise<KeyValueStore> => {
  const small = new Map<string, string>(), big = new Map<string, string>()
  const backend: Backend = { keys: async () => [...big.keys()], get: async k => big.get(k), put: async (k, v) => { big.set(k, v) }, delete: async k => { big.delete(k) } }
  return bigStore({ getItem: k => small.get(k) ?? null, setItem: (k, v) => { small.set(k, v) }, removeItem: k => { small.delete(k) } }, backend)
}

test('이벤트 직전으로 되돌리고, 되돌린 뒤에도 다시 되돌릴 수 있다', async () => {
  const store = await mem()
  useSlot(store, 0)
  await saveWorld(store, newWorld(1))
  const load = async () => { const r = await loadWorld(store, 0); if (!r?.ok) throw new Error('불러오기 실패'); return r.world }
  const w = await load(), before = toJson(w)
  expect(await readUndo(store, w)).toBeNull()
  for (let round = 0; round < 2; round++) {
    const world = await load()
    await (await prepareUndo(store, world, 'FA'))()
    await runAdmin(world, D, 'freeAgent', '', true)
    await saveWorld(store, world)
    expect((await readUndo(store, world))!.label).toBe('FA')
    const back = await restoreUndo(store, world)
    expect(back.me.freeAgent).toBeFalsy()
    expect(toJson(back)).toBe(before)
  }
})

test('칸의 게임이 바뀌었거나 지웠으면 되돌릴 것이 없다', async () => {
  const store = await mem()
  useSlot(store, 0)
  const w = newWorld(1)
  await (await prepareUndo(store, w, '승격'))()
  expect(await readUndo(store, newWorld(2))).toBeNull()
  await dropUndo(store, 0)
  expect(await readUndo(store, w)).toBeNull()
})

test('관리자 게임에 들어갔다 와도 이어하기는 하던 칸이다', async () => {
  const store = await mem()
  await store.setItem(SAVE_KEYS[0], 'a'); await store.setItem(SAVE_KEYS[1], 'b')
  await store.setItem('baseball-career-slot', '1') // 마지막 칸을 따로 적지 않던 때의 저장
  useSlot(store, ADMIN_SLOTS.hitter)
  expect(inAdmin(store)).toBe(true)
  expect(lastSlot(store)).toBe(1)
})

test('지난 시즌 보관 기록이 있어도 되돌린 뒤 남는다', async () => {
  const store = await mem()
  useSlot(store, 0)
  const w = newWorld(1)
  const year = w.year - 1
  w.pendingYears = { [year]: { year, players: {}, lines: {}, lg: {} } as unknown as NonNullable<typeof w.pendingYears>[number] }
  await saveWorld(store, w)
  const load = async () => { const r = await loadWorld(store, 0); if (!r?.ok) throw new Error('불러오기 실패'); return r.world }
  const world = await load()
  const before = await exportGame(store, world)
  await (await prepareUndo(store, world, 'FA'))()
  await runAdmin(world, D, 'freeAgent', '', true)
  await saveWorld(store, world)
  const back = await restoreUndo(store, world)
  expect(Object.keys(JSON.parse(await exportGame(store, back)).years)).toEqual([String(year)])
  expect(JSON.parse(await exportGame(store, back)).years).toEqual(JSON.parse(before).years)
})
