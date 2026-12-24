import { expect, test } from 'vitest'
import { advisers, deciders, DUTIES, stakeOf, type Duty } from '../../src/career/authority'
import { opinionsFor, OPINION_W } from '../../src/career/opinions'
import { ask, asksFor } from '../../src/career/requests'
import type { XRec } from '../../src/career/slump'
import { npcOf } from '../../src/npc/state'
import { newWorld } from './fixtures'

test('권한 표: 업무마다 결정자가 있고, 분석팀은 데이터 분석·보고만 결정한다', () => {
  const duties = Object.keys(DUTIES) as Duty[]
  expect(duties).toHaveLength(20)
  for (const d of duties) expect(deciders(d).length).toBeGreaterThan(0)
  expect(duties.filter(d => deciders(d).includes('analyst'))).toEqual(['data'])
  expect(deciders('mental')).toEqual(['manager', 'coach']); expect(deciders('position')).toEqual(['manager', 'coach'])
  expect(stakeOf('slumpUse', 'front')).toBe('△'); expect(stakeOf('hotUse', 'front')).toBe('—')
  expect(advisers('start')).toEqual(['coach', 'medical', 'analyst'])
  expect(duties.filter(d => deciders(d).includes('medical'))).toEqual(['rehab'])   // 메디컬은 부상 관리·재활만 결정한다
})

const rec = (o: string, x: XRec['x']): XRec => ({ o, x, risp: false, on: 0, rbi: 0 })

test('○ 의견: 코치는 피로로, 분석팀은 기대 결과와 실제의 차이로 본다. 크기는 한 명 ±8%p 안', () => {
  const w = newWorld(1), st = w.status[w.me.playerId]
  st.fatigue = 80
  expect(opinionsFor(w, 'start', 'more').opinions.find(o => o.role === 'coach')!.stance).toBe(-1)
  expect(opinionsFor(w, 'start', 'less').opinions.find(o => o.role === 'coach')!.stance).toBe(1) // 쉬겠다는 요청에는 찬성
  st.fatigue = 10
  expect(opinionsFor(w, 'start', 'more').opinions.find(o => o.role === 'coach')!.stance).toBeGreaterThan(0)
  // 결과는 나쁜데 내용은 좋다 → 분석팀은 기회를 주자는 쪽
  w.me.xlog = Array.from({ length: 40 }, () => rec('OUT', [0.05, 0.3, 0.08, 0.01]))
  const unlucky = opinionsFor(w, 'start', 'more')
  expect(unlucky.opinions.find(o => o.role === 'analyst')!.stance).toBeGreaterThan(0.3)
  // 결과만 좋았다 → 거품이라고 본다
  w.me.xlog = Array.from({ length: 40 }, () => rec('1B', [0.05, 0.3, 0.08, 0.01]))
  expect(opinionsFor(w, 'start', 'more').opinions.find(o => o.role === 'analyst')!.stance).toBeLessThan(-0.3)
  w.me.xlog = []
  expect(opinionsFor(w, 'start', 'more').opinions.find(o => o.role === 'analyst')!.stance).toBe(0) // 자료 부족
  for (const o of unlucky.opinions) expect(Math.abs(o.shift)).toBeLessThanOrEqual(OPINION_W * 1.5)
  // 신뢰가 높은 인물의 의견이 더 무겁다
  st.fatigue = 80
  npcOf(w, 'coach').trust = 10; const low = opinionsFor(w, 'start', 'more').opinions.find(o => o.role === 'coach')!.shift
  npcOf(w, 'coach').trust = 90; const high = opinionsFor(w, 'start', 'more').opinions.find(o => o.role === 'coach')!.shift
  expect(Math.abs(high)).toBeGreaterThan(Math.abs(low))
})

test('프런트 △: 부진이 길고 옵션이 남은 MLB 선수에게만 기용 확대에 제동', () => {
  const w = newWorld(1), me = w.me.playerId
  w.me.level = 'MLB'; w.status[me].form = -4; w.status[me].optionsUsed = 0
  const front = (duty: Duty) => opinionsFor(w, duty, 'more').opinions.find(o => o.role === 'front')
  expect(front('slumpUse')).toMatchObject({ stake: '△', stance: -1 })
  expect(front('hotUse')).toBeUndefined() // 호조 기용에는 관여하지 않는다
  expect(opinionsFor(w, 'slumpUse', 'less').opinions.some(o => o.role === 'front')).toBe(false) // 덜 뛰겠다는 요청에는 관여하지 않는다
  w.status[me].form = 0; expect(front('slumpUse')).toBeUndefined()
  w.status[me].form = -4; w.me.level = 'AAA'; expect(front('slumpUse')).toBeUndefined()
})

test('요청: 의견이 힌트와 결과에 나오고, 신뢰가 낮아 확률 0인 요청은 의견으로 뒤집히지 않는다', () => {
  const w = newWorld(1); w.phase = 'season'; w.dayIndex = 30
  const start = asksFor(w, 'manager').find(a => a.id === 'mgr.start')
  expect(start?.hint).toContain('코치')
  npcOf(w, 'manager').trust = 10
  w.status[w.me.playerId].fatigue = 5; w.me.xlog = Array.from({ length: 40 }, () => rec('OUT', [0.05, 0.3, 0.08, 0.01]))
  const r = ask(w, 'mgr.start')
  expect(r.ok).toBe(false); expect(r.opinions).toContain('분석팀')
})

test('D-2b·c: 훈련은 감독·분석·프런트, 트레이드·연장은 감독·코치·분석이 의견을 낸다', () => {
  const w = newWorld(1), st = w.status[w.me.playerId]
  const roles = (duty: Duty, arg?: string) => opinionsFor(w, duty, 'more', arg).opinions.map(o => o.role)
  expect(roles('trade')).toEqual(['manager', 'coach', 'analyst']); expect(roles('renew')).toEqual(['manager', 'coach', 'analyst'])
  expect(roles('training', 'batting')).toEqual(['manager', 'analyst']) // 프런트 △는 육성 계획이 있을 때만
  w.me.role = { ...(w.me.role ?? {}), plan: 'develop' } as never
  expect(roles('training', 'batting')).toEqual(['manager', 'front', 'analyst'])
  st.fatigue = 80
  expect(opinionsFor(w, 'training', 'more', 'batting').opinions.find(o => o.role === 'manager')!.stance).toBeLessThan(0) // 피로가 높으면 훈련이 부담
  expect(opinionsFor(w, 'training', 'more', 'fielding').opinions.find(o => o.role === 'analyst')!.stance).toBe(0) // 수비는 자료가 없다
  // 기대 성적이 좋으면 분석팀은 연장에 찬성, 트레이드에는 반대
  w.me.xlog = Array.from({ length: 40 }, () => rec('2B', [0.2, 0.4, 0.2, 0.02]))
  expect(opinionsFor(w, 'renew', 'more').opinions.find(o => o.role === 'analyst')!.stance).toBeGreaterThan(0)
  expect(opinionsFor(w, 'trade', 'more').opinions.find(o => o.role === 'analyst')!.stance).toBeLessThan(0)
  // 기대 성적이 떨어지는 중이면 분석팀은 훈련에 찬성
  w.me.xlog = [...Array.from({ length: 60 }, () => rec('2B', [0.2, 0.4, 0.2, 0.02])), ...Array.from({ length: 40 }, () => rec('OUT', [0.0, 0.1, 0.02, 0]))]
  expect(opinionsFor(w, 'training', 'more', 'batting').opinions.find(o => o.role === 'analyst')!.stance).toBe(1)
  expect(asksFor(w, 'front').find(a => a.id === 'front.extend')).toBeDefined()
})

test('메디컬 ○: 평소에는 의견을 내지 않고, 피로가 높거나 부상이 잦을 때만 반대한다(기존 요청의 확률을 흔들지 않는다)', () => {
  const w = newWorld(1), st = w.status[w.me.playerId]
  const med = (duty: Duty, dir: 'more' | 'less' = 'more', arg?: string) => opinionsFor(w, duty, dir, arg).opinions.find(o => o.role === 'medical')
  st.fatigue = 20
  expect(med('start')).toBeUndefined(); expect(med('slumpUse')).toBeUndefined(); expect(med('penRole')).toBeUndefined(); expect(med('training', 'more', 'batting')).toBeUndefined()
  st.fatigue = 80
  expect(med('start')!.stance).toBe(-1); expect(med('start', 'less')!.stance).toBe(1)   // 더 뛰겠다는 요청엔 반대, 쉬겠다는 요청엔 찬성
  expect(Math.abs(med('start')!.shift)).toBeLessThanOrEqual(OPINION_W * 1.5)
  st.fatigue = 70; expect(med('training', 'more', 'batting')!.stance).toBeLessThan(0)
  st.fatigue = 20; st.hist = [{ part: 'leg', day: 1, major: false }, { part: 'leg', day: 5, major: false }, { part: 'knee', day: 9, major: false }]
  expect(med('start')!.stance).toBeCloseTo(-0.5)
  expect(opinionsFor(w, 'trade', 'more').opinions.some(o => o.role === 'medical')).toBe(false)   // △는 아직 의견이 없다
})
