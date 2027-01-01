/* 관리자 모드의 되돌리기: 이벤트를 만들기 직전의 게임을 칸마다 하나 남긴다. 새로고침해도 남는다 */
import type { World } from '../career/world'
import { compress, currentSlot, decompress, exportGame, importGame, loadWorld, replaceGame, SAVE_KEYS, type KeyValueStore } from '../save'

type Undo = { seed: number; player: string; label: string; game: string }
const keyOf = (slot: number) => `${SAVE_KEYS[slot]}-admin-undo`

async function write(store: KeyValueStore, key: string, text: string): Promise<void> {
  if (store.archive) await store.archive.put(key, text)
  else await store.setItem(key, text)
}

export async function dropUndo(store: KeyValueStore, slot: number): Promise<void> {
  if (store.archive) await store.archive.delete(keyOf(slot))
  else await store.removeItem(keyOf(slot))
}

/** 지금 칸의 되돌릴 거리. 칸의 게임이 바뀌었으면 없는 것으로 본다 */
export async function readUndo(store: KeyValueStore, world: World): Promise<Undo | null> {
  const key = keyOf(currentSlot(store)), text = store.archive ? await store.archive.get(key) : store.getItem(key)
  if (!text) return null
  const u: Undo = JSON.parse(await decompress(text))
  return u.seed === world.seed && u.player === world.me.playerId ? u : null
}

/** 지금 게임을 담는다. 돌려주는 함수를 부르면 남긴다(이벤트가 실패하면 부르지 않아 앞의 되돌릴 거리가 남는다) */
export async function prepareUndo(store: KeyValueStore, world: World, label: string): Promise<() => Promise<void>> {
  const u: Undo = { seed: world.seed, player: world.me.playerId, label, game: await exportGame(store, world) }
  const text = await compress(JSON.stringify(u)), key = keyOf(currentSlot(store))
  return () => write(store, key, text)
}

/** 남겨 둔 게임으로 지금 칸을 바꾸고 다시 읽는다. 되돌릴 거리는 남겨 두어 다시 되돌릴 수 있다 */
export async function restoreUndo(store: KeyValueStore, world: World): Promise<World> {
  const u = await readUndo(store, world), slot = currentSlot(store)
  if (!u) throw new Error('되돌릴 것이 없습니다')
  const imported = await importGame(u.game)
  if (!imported.ok) throw new Error('되돌리기 저장을 읽지 못했습니다')
  await replaceGame(store, slot, imported.world)
  const loaded = await loadWorld(store, slot)
  if (!loaded?.ok) throw new Error('되돌린 게임을 읽지 못했습니다')
  return loaded.world
}
