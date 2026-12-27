import { replaceManager } from '../../src/career/manager-review'
import { GUT, gut, assignOrder, ensureOrder, orderToday, slotScore } from '../../src/career/batting-order'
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

test('전통·80~00년대의 9번은 가장 약한 타자, 현대의 9번은 하위 타순 가운데 출루·주루가 가장 좋은 타자다', () => {
  const w = newWorld(1), ps = hitters(w)
  for (const e of ['classic', 'specialist'] as Era[]) {
    const nine = assignOrder(e, ps)[8], last = [...ps].sort((a, b) => hitterValue(a) - hitterValue(b))[0]
    expect(hitterValue(nine)).toBeLessThanOrEqual(hitterValue(last) + 8) // 7·8번을 채운 뒤 남은 약한 쪽
  }
  // 분석형은 1~6번을 먼저 채운 뒤 9번을 7·8번보다 앞서 채운다: 남은 선수 가운데 9번 칸 점수(선구안·주력)가 가장 높은 선수다
  const order = assignOrder('analytic', ps), nine = order[8], ob = (p: typeof nine) => slotScore('analytic', 9, p)
  for (const p of order.slice(6, 8)) expect(ob(nine)).toBeGreaterThanOrEqual(ob(p))
})

test('주간 타순은 같은 주에는 그대로이고 새 주에는 다시 정한다', () => {
  const w = newWorld(1); w.phase = 'season'; w.dayIndex = 7
  ensureOrder(w)
  const key = clubKey('NYY', 'MLB'), first = structuredClone(w.order![key])
  w.dayIndex = 10; ensureOrder(w); expect(w.order![key]).toEqual(first)
  w.dayIndex = 14; ensureOrder(w); expect(w.order![key].day).toBe(14); expect(w.order![key].ids).toHaveLength(9)
})

test('깊은 부진은 인내심이 낮은 감독이 주중에 그 칸에서 내리고, 얕은 부진은 그대로 둔다', () => {
  const w = newWorld(1); w.phase = 'season'; w.dayIndex = 7; ensureOrder(w)
  const key = clubKey('NYY', 'MLB'), stored = w.order![key].ids, spots = stored.map(id => ({ player: w.players[id] }))
  const era = w.managers?.NYY?.style.order
  expect(era).toBeDefined()
  const first = () => orderToday(w, 'NYY', spots, stored, () => 0).map(s => s.player.id)
  const base = first()
  w.status[base[0]].form = -1; expect(first()).toEqual(base) // 얕은 부진
  w.status[base[0]].form = -5; expect(first()[0]).not.toBe(base[0]) // 어느 감독이든 견디지 못하는 부진
})

test('감독의 호불호는 같은 감독과 선수에게는 늘 같고, 감독이 바뀌면 달라진다', () => {
  const w = newWorld(1), id = hitters(w)[0].id, g = gut(w, 'NYY', id)
  expect(gut(w, 'NYY', id)).toBe(g); expect(Math.abs(g)).toBeLessThanOrEqual(GUT)
  const others = hitters(w).map(p => gut(w, 'NYY', p.id)); expect(new Set(others).size).toBeGreaterThan(1)
  replaceManager(w, 'NYY'); expect(gut(w, 'NYY', id)).not.toBe(g)
})
