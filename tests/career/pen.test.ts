import { assignPen, myPenRole, refreshPen } from '../../src/career/pen'
import { emptyStat, clubKey, type PenRole, type World } from '../../src/career/world'
import { newWorld } from './fixtures'

const ROLES: PenRole[] = ['closer', 'setup', 'middle', 'oneout', 'swing', 'long', 'opener', 'chase', 'mopup']
const mlb = (w: World) => clubKey(w.me.teamId, 'MLB')
const count = (r: Record<string, PenRole>, role: PenRole) => Object.values(r).filter(x => x === role).length
const line = (w: World, id: string, p: Partial<ReturnType<typeof emptyStat>['pitch']>) => { const s = emptyStat(); s.g = 60; Object.assign(s.pitch, p); w.stats[id] = s }

test('보직은 비로테이션 투수에게만 주고, 마무리 1명·셋업 2명이며 같은 입력이면 같다', () => {
  const w = newWorld(1), key = mlb(w), a = assignPen(w, key)
  expect(assignPen(w, key)).toEqual(a)
  expect(Object.values(a).every(r => ROLES.includes(r))).toBe(true)
  expect(Object.keys(a).every(id => w.players[id].position === 'P' && w.clubs[key].includes(id))).toBe(true)
  expect(count(a, 'closer')).toBe(1); expect(count(a, 'setup')).toBe(2)
  expect(count(a, 'mopup')).toBeLessThanOrEqual(1)
})

test('성적이 보직을 바꾼다: 압도적인 성적의 투수가 클로저가 되고, 부진한 클로저는 밀린다', () => {
  const w = newWorld(1), key = mlb(w), base = assignPen(w, key)
  const closer = Object.keys(base).find(id => base[id] === 'closer')!
  const other = Object.keys(base).find(id => base[id] === 'middle' || base[id] === 'chase')!
  w.players[other].pitch = { ...w.players[closer].pitch! } // 능력은 같고 성적만 다르게
  line(w, closer, { outs: 300, r: 90, bb: 60, h: 100, hr: 20, k: 40 })
  line(w, other, { outs: 300, r: 8, bb: 10, h: 40, hr: 2, k: 160 })
  const next = assignPen(w, key)
  expect(next[other]).toBe('closer')
  expect(next[closer]).not.toBe('closer')
})

test('주간 갱신은 모든 클럽에 보직을 저장하고, 다시 해도 흔들리지 않는다', () => {
  const w = newWorld(1)
  refreshPen(w)
  const first = structuredClone(w.pen!)
  expect(Object.keys(first).length).toBe(Object.keys(w.clubs).length)
  refreshPen(w)
  for (const k of Object.keys(first)) expect(w.pen![k as keyof typeof w.pen].roles).toEqual(first[k as keyof typeof first].roles)
  expect(myPenRole(w) === undefined || ROLES.includes(myPenRole(w)!)).toBe(true)
})
