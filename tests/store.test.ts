import { closeSeason, preserve } from '../src/career/archive'
import { emptyStat } from '../src/career/world'
import { archiveAt, archiveYears, exportGame, importGame, loadWorld, replaceGame, toJson } from '../src/save'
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
  const b: Backend = { keys: async () => [...m.keys()], get: async k => m.get(k), put: async (k, v) => { m.set(k, v) }, delete: async k => { m.delete(k) } }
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

test('보관 실패 시 본 저장을 쓰지 않고, 재시도·파일 왕복·칸 삭제 때 원본을 지킨다', async () => {
  const w = newWorld(1), id = w.clubs['LAD:AAA'][0], { b, m } = backend(), store = await bigStore(mem(), b)
  const name = w.players[id].name
  w.stats[id] = emptyStat()
  w.stats[id].bat.pa = 100
  preserve(w, id)
  delete w.players[id]; delete w.status[id]
  w.clubs['LAD:AAA'].splice(w.clubs['LAD:AAA'].indexOf(id), 1)
  closeSeason(w)
  w.year++
  const put = b.put
  b.put = async () => { throw Error() }
  await expect(saveWorld(store, w)).rejects.toThrow()
  expect(m.size).toBe(0)
  b.put = put
  await saveWorld(store, w)
  await saveWorld(store, w)
  expect([...m.keys()]).toEqual([SAVE_KEY + '-archive-2027', SAVE_KEY])
  const r = await loadWorld(store)
  if (!r?.ok) throw Error()
  expect(r.world.recentYears![0].players[id].name).toBe(name)
  const file = await importGame(await exportGame(store, r.world))
  expect(file.ok && file.world.pendingYears![2027].lines[id][0].stat.bat.pa).toBe(100)
  m.set(SAVE_KEYS[1] + '-archive-2027', 'other')
  await store.removeItem(SAVE_KEY)
  expect([...m.values()]).toEqual(['other'])
})

test('옛 파일의 내 기록을 이전하고 작은 저장에는 최근 점수만 남긴다', async () => {
  const w = newWorld(1), id = w.me.playerId, small = mem(), stat = emptyStat()
  stat.bat.pa = 80
  w.me.seasons.push({ year: w.year - 1, teamId: w.me.teamId, level: 'AAA', stat })
  const r = await importGame(toJson(w))
  if (!r.ok) throw Error()
  expect(r.world.pendingYears![2026].lines[id][0].level).toBe('AAA')
  await saveWorld(small, r.world)
  const loaded = await loadWorld(small)
  expect(loaded?.ok && loaded.world.history?.[id][0].slice(0, 3)).toEqual([2026, 'AAA', 80])
  expect(small.m.size).toBe(1)
})

test('재실행은 세 해만 읽고, 그 이전과 은퇴자 기록은 파일을 옮겨도 남는다', async () => {
  const w = newWorld(1), id = w.me.playerId, { b } = backend()
  const store = await bigStore(mem(), b)
  for (let n = 0; n < 4; n++) {
    const stat = emptyStat()
    stat.g = 50 + n; stat.bat.pa = 200 + n
    w.stats[id] = stat
    closeSeason(w)
    w.stats = {}; w.year++
    await saveWorld(store, w)
  }
  const read: string[] = [], get = b.get
  b.get = async k => { read.push(k); return get(k) }
  const r = await loadWorld(store)
  if (!r?.ok) throw Error()
  expect(read).toEqual([2028, 2029, 2030].map(y => SAVE_KEY + '-archive-' + y))
  expect(r.world.history?.[id].map(p => p[0])).toEqual([2028, 2029, 2030])
  const file = await importGame(await exportGame(store, r.world))
  if (!file.ok) throw Error()
  const other = await bigStore(mem(), backend().b)
  await replaceGame(other, 0, file.world)
  const copy = await loadWorld(other)
  if (!copy?.ok) throw Error()
  expect(await archiveYears(other, copy.world)).toEqual([2030, 2029, 2028, 2027])
  expect((await archiveAt(other, copy.world, 2027)).lines[id][0].stat.g).toBe(50)
})
