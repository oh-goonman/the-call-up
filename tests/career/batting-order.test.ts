import { assignOrder, ensureOrder, slotScore } from '../../src/career/batting-order'
import { hitterValue } from '../../src/career/overall'
import type { Era } from '../../src/career/staff'
import { newWorld } from './fixtures'
import { clubKey } from '../../src/career/world'

const hitters = (w: ReturnType<typeof newWorld>, team = 'NYY') => w.clubs[clubKey(team, 'MLB')].map(id => w.players[id]).filter(p => p.position !== 'P').slice(0, 9)
const ERAS: Era[] = ['classic', 'specialist', 'analytic']

test('같은 9명을 세 성향이 서로 다르게 세우고, 모두 9명을 한 번씩 쓴다', () => {
  const w = newWorld(1), ps = hitters(w)
  const orders = ERAS.map(e => assignOrder(e, ps).map(p => p.id))
  for (const o of orders) expect([...o].sort()).toEqual(ps.map(p => p.id).sort())
  expect(new Set(orders.map(o => o.join())).size).toBeGreaterThan(1)
})

test('전통·80~00년대의 9번은 가장 약한 타자, 현대의 9번은 출루·주루가 가장 좋은 타자 쪽이다', () => {
  const w = newWorld(1), ps = hitters(w)
  for (const e of ['classic', 'specialist'] as Era[]) {
    const nine = assignOrder(e, ps)[8], last = [...ps].sort((a, b) => hitterValue(a) - hitterValue(b))[0]
    expect(hitterValue(nine)).toBeLessThanOrEqual(hitterValue(last) + 8) // 7·8번을 채운 뒤 남은 약한 쪽
  }
  const nine = assignOrder('analytic', ps)[8], ob = (p: typeof nine) => slotScore('analytic', 9, p)
  expect(ps.filter(p => ob(p) > ob(nine)).length).toBeLessThanOrEqual(3) // 9번 칸을 앞서 채우므로 상위권에 든다
})

test('주간 타순은 같은 주에는 그대로이고 새 주에는 다시 정한다', () => {
  const w = newWorld(1); w.phase = 'season'; w.dayIndex = 7
  ensureOrder(w)
  const key = clubKey('NYY', 'MLB'), first = structuredClone(w.order![key])
  w.dayIndex = 10; ensureOrder(w); expect(w.order![key]).toEqual(first)
  w.dayIndex = 14; ensureOrder(w); expect(w.order![key].day).toBe(14); expect(w.order![key].ids).toHaveLength(9)
})
