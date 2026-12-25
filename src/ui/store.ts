import { SAVE_KEYS, type KeyValueStore } from '../save'

export interface Backend { replace?(key: string, main: string, years: Map<string, string>): Promise<void>; keys?(): Promise<IDBValidKey[]>; get(k: string): Promise<string | undefined>; put(k: string, v: string): Promise<void>; delete(k: string): Promise<void> }

/** 저장은 IndexedDB에 둔다(localStorage는 5MB 안팎뿐이다). 화면이 바로 읽어야 해서 켤 때 메모리에 올려 둔다. 설정 같은 다른 키는 localStorage에 그대로 둔다 */
export async function bigStore(small: KeyValueStore, big: Backend): Promise<KeyValueStore> {
  // localStorage에 남은 저장은 아직 옮기지 않았거나 IndexedDB를 못 열었을 때 쓴 것이라 더 새롭다
  const saved = new Map<string, string | null>()
  for (const k of SAVE_KEYS) saved.set(k, small.getItem(k) ?? (await big.get(k)) ?? null)
  return {
    archive: big,
    replace: big.replace && (async (key, main, years) => {
      await big.replace!(key, main, years)
      saved.set(key, main)
      small.removeItem(key)
    }),
    getItem: k => (saved.has(k) ? saved.get(k)! : small.getItem(k)),
    async setItem(k, v) {
      if (!saved.has(k)) return small.setItem(k, v)
      await big.put(k, v)
      saved.set(k, v)
      small.removeItem(k)
    },
    async removeItem(k) {
      small.removeItem(k)
      if (!saved.has(k)) return
      for (const key of await big.keys?.() ?? []) if (String(key).startsWith(k + '-archive-')) await big.delete(String(key))
      saved.set(k, null)
      await big.delete(k)
    },
  }
}

async function indexedDbBackend(): Promise<Backend> {
  const open = indexedDB.open('baseball-career', 1)
  open.onupgradeneeded = () => open.result.createObjectStore('save')
  const db = await new Promise<IDBDatabase>((ok, no) => { open.onsuccess = () => ok(open.result); open.onerror = () => no(open.error) })
  const run = <T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>) => new Promise<T>((ok, no) => {
    const tx = db.transaction('save', mode), req = fn(tx.objectStore('save'))
    tx.oncomplete = () => ok(req.result)
    tx.onerror = tx.onabort = () => no(tx.error) // 공간이 없으면 abort로 온다
  })
  return {
    // 파일 교체가 용량 부족으로 실패하면 기존 칸 전체가 그대로 남아야 한다.
    replace: async (key, main, years) => {
      await run('readwrite', s => {
        const prefix = key + '-archive-'
        s.delete(IDBKeyRange.bound(prefix, prefix + '\uffff'))
        for (const [k, v] of years) s.put(v, k)
        return s.put(main, key)
      })
    },
    keys: () => run('readonly', s => s.getAllKeys()),
    get: k => run('readonly', s => s.get(k)),
    put: async (k, v) => { await run('readwrite', s => s.put(v, k)) },
    delete: async k => { await run('readwrite', s => s.delete(k)) },
  }
}

/** 탭 둘이 열리면 서로 덮어쓴다. 먼저 연 탭만 시작하고, 둘째 탭은 그 탭이 닫히면 이어서 시작한다 */
export function onlyTab(locks: Pick<LockManager, 'request'> | undefined, start: () => void, blocked: () => void): void {
  if (!locks) return start()
  const hold = () => { start(); return new Promise<never>(() => {}) } // 끝나지 않아야 탭이 닫힐 때까지 잠금을 쥔다
  void locks.request('baseball-career', { ifAvailable: true }, lock => {
    if (lock) return hold()
    blocked()
    void locks.request('baseball-career', hold)
    return undefined
  })
}

/** IndexedDB를 못 쓰는 환경이면 localStorage만 쓴다 */
export const openStore = async (): Promise<KeyValueStore> => {
  try { return await bigStore(localStorage, await indexedDbBackend()) } catch { return localStorage }
}
