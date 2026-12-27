import { describe, expect, it, vi } from 'vitest'
import { loadWorld, saveWorld, type KeyValueStore } from '../../src/save'
import type { Ctx } from '../../src/ui/app'
import { mountApp } from '../../src/ui/app'
import { onlyTab } from '../../src/ui/store'
import { newWorld } from '../career/fixtures'

// 화면은 그리지 않고 ctx만 붙잡는다
const seen = vi.hoisted(() => ({ ctx: null as unknown }))
vi.mock('../../src/ui/screens/start', () => ({ renderStart: (ctx: unknown) => { seen.ctx = ctx; return [] } }))
vi.mock('../../src/ui/tooltip', () => ({ hideTip: () => {}, installTips: () => {} }))
vi.mock('../../src/ui/progress', () => ({ progressStart: () => {}, progressDone: () => {} }))
vi.mock('../../src/ui/dom', () => ({ h: () => ({}) }))

const memory = (): KeyValueStore => {
  const m = new Map<string, string>()
  return { getItem: k => m.get(k) ?? null, setItem: (k, v) => { m.set(k, v) }, removeItem: k => { m.delete(k) } }
}
const mount = (store: KeyValueStore) => {
  mountApp({ replaceChildren: () => {}, append: () => {}, querySelector: () => null } as unknown as HTMLElement, store)
  return () => seen.ctx as Ctx
}
const stored = async (store: KeyValueStore) => { const r = await loadWorld(store); return r?.ok ? r.world : null }
const fail = async (ctx: Ctx) => ctx.run(async () => { ctx.world!.me.popularity = 99; throw new Error('중간에 실패') })

describe('진행 중 오류', () => {
  it('반쯤 바뀐 상태를 버리고 마지막 저장본으로 돌아간다', async () => {
    const store = memory(), ctx = mount(store)
    ctx().setWorld(newWorld(1))
    await ctx().run(async () => {})
    await fail(ctx())
    expect(ctx().world!.me.popularity).toBe(20)
    expect(ctx().ui.message).toBe('중간에 실패')
    await ctx().run(async () => {})
    expect((await stored(store))!.me.popularity).toBe(20)
  })

  it('막 만들거나 불러온 게임은 이전 저장으로 되돌아가지 않는다', async () => {
    const store = memory()
    await saveWorld(store, newWorld(1))
    const ctx = mount(store), next = newWorld(2)
    ctx().setWorld(next)
    await fail(ctx())
    expect(ctx().world!.seed).toBe(2)
    expect(ctx().world!.me.popularity).toBe(20)
  })
})

describe('탭 하나만', () => {
  // navigator.locks는 브라우저와 Node 24 이상에만 있다(README의 요구 버전). 없는 환경에서는 건너뛴다
  it.skipIf(!globalThis.navigator?.locks)('둘째 탭은 첫 탭이 닫힐 때까지 시작하지 않는다', async () => {
    let close!: () => void
    const held = new Promise<void>(r => { close = r })
    void navigator.locks.request('baseball-career', () => held)
    const start = vi.fn(), blocked = vi.fn()
    onlyTab(navigator.locks, start, blocked)
    await vi.waitFor(() => expect(blocked).toHaveBeenCalled())
    expect(start).not.toHaveBeenCalled()
    close()
    await vi.waitFor(() => expect(start).toHaveBeenCalledTimes(1))
  })
})
