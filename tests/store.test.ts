import { expect, test } from 'vitest'
import { SAVE_KEY, SAVE_KEYS, saveWorld, type KeyValueStore } from '../src/save'
import { bigStore, type Backend } from '../src/ui/store'
import { newWorld } from './career/fixtures'

const mem = (init: Record<string, string> = {}) => {
  const m = new Map(Object.entries(init))
  return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v) }, removeItem: (k: string) => { m.delete(k) } }
}
const backend = () => {
  const m = new Map<string, string>()
  const b: Backend = { get: async k => m.get(k), put: async (k, v) => { m.set(k, v) }, delete: async k => { m.delete(k) } }
  return { m, b }
}

test('저장은 큰 저장소에 두고, 다른 키는 localStorage에 둔다', async () => {
  const small = mem({ [SAVE_KEY]: '옛 저장', other: '1' }), { m, b } = backend()
  const store = await bigStore(small, b)
  expect(store.getItem(SAVE_KEY)).toBe('옛 저장') // 옮기기 전의 저장도 읽는다
  await store.setItem(SAVE_KEY, '새 저장')
  expect([store.getItem(SAVE_KEY), m.get(SAVE_KEY), small.m.has(SAVE_KEY)]).toEqual(['새 저장', '새 저장', false])
  await store.setItem('other', '2')
  expect([store.getItem('other'), m.has('other')]).toEqual(['2', false])
  expect((await bigStore(small, b)).getItem(SAVE_KEY)).toBe('새 저장')
  await store.removeItem(SAVE_KEY)
  expect([store.getItem(SAVE_KEY), m.has(SAVE_KEY)]).toEqual([null, false])
})

test('200만 자를 넘어도 저장하고, 쓰기에 실패하면 알린다', async () => {
  const w = newWorld(1)
  w.news = Array.from({ length: 1500 }, () => ({ year: 2027, dayIndex: 0, text: Array.from({ length: 2000 }, () => Math.random().toString(36)[2] ?? 'a').join('') }))
  const { m, b } = backend()
  await saveWorld(await bigStore(mem(), b), w)
  expect(m.get(SAVE_KEY)!.length).toBeGreaterThan(2_000_000)
  const broken: KeyValueStore = await bigStore(mem(), { ...b, put: async () => { throw new DOMException('quota', 'QuotaExceededError') } })
  await expect(saveWorld(broken, newWorld(1))).rejects.toThrow('저장 공간이 부족합니다')
})

test('저장 칸 2·3도 큰 저장소에 둔다', async () => {
  const small = mem(), { m, b } = backend()
  const store = await bigStore(small, b)
  for (const k of SAVE_KEYS) await store.setItem(k, k)
  expect([...m.keys()]).toEqual(SAVE_KEYS)
  expect(small.m.size).toBe(0)
  expect((await bigStore(small, b)).getItem(SAVE_KEYS[2])).toBe(SAVE_KEYS[2])
})
