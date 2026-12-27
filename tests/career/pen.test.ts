import { assignPen, ensurePen, myPenRole, patchPen, refreshPen } from '../../src/career/pen'
import { emptyStat, clubKey, type PenRole, type World } from '../../src/career/world'
import { newWorld } from './fixtures'
import { PEN } from '../../src/career/rules'
import { managerOf } from '../../src/career/staff'

const ROLES: PenRole[] = ['closer', 'setup', 'middle', 'oneout', 'swing', 'long', 'opener', 'chase', 'mopup']
const mlb = (w: World) => clubKey(w.me.teamId, 'MLB')
const count = (r: Record<string, PenRole>, role: PenRole) => Object.values(r).filter(x => x === role).length
const line = (w: World, id: string, p: Partial<ReturnType<typeof emptyStat>['pitch']>) => { const s = emptyStat(); s.g = 60; Object.assign(s.pitch, p); w.stats[id] = s }

test('보직은 비로테이션 투수에게만 주고, 마무리 1명·셋업 2명이며 같은 입력이면 같다', () => {
  const w = newWorld(1), key = mlb(w)
  managerOf(w, w.me.teamId).style.pitching = 'specialist'   // 전통형 감독은 셋업을 따로 두지 않는다(월드 구성에 따라 다르다)
  const a = assignPen(w, key)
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

test('주중 명단 변화: 올라온 투수는 바로 보직을 받고, 남은 투수는 보직을 지키며, 빠진 클로저 자리는 채운다', () => {
  const w = newWorld(1); w.phase = 'season'; w.dayIndex = 3
  refreshPen(w)
  const key = mlb(w), aaa = clubKey(w.me.teamId, 'AAA'), before = { ...w.pen![key].roles }, day = w.pen![key].day
  const closer = Object.keys(before).find(id => before[id] === 'closer')!
  const up = w.clubs[aaa].find(id => id in w.pen![aaa].roles)! // AAA 불펜 투수
  // 클로저를 내리고 AAA 불펜 투수를 올린다
  w.clubs[key] = [...w.clubs[key].filter(id => id !== closer), up]
  w.clubs[aaa] = [...w.clubs[aaa].filter(id => id !== up), closer]
  ensurePen(w); patchPen(w) // 아침: 주간 평가 날이 아니어도 고친다
  const after = w.pen![key].roles
  expect(after[up]).toBeDefined(); expect(after[closer]).toBeUndefined()
  expect(count(after, 'closer')).toBe(1)
  expect(w.pen![aaa].roles[closer]).toBeDefined()
  // 빈 자리 없이 한 명이 더 오면 남은 투수의 보직(중간계투 말고)은 그대로다
  const kept = { ...after }, extra = w.clubs[aaa].find(id => id in w.pen![aaa].roles && id !== closer)!
  w.clubs[key] = [...w.clubs[key], extra]; w.clubs[aaa] = w.clubs[aaa].filter(id => id !== extra)
  patchPen(w)
  expect(w.pen![key].roles[extra]).toBeDefined()
  for (const id of Object.keys(kept)) if (kept[id] !== 'middle') expect(w.pen![key].roles[id]).toBe(kept[id])
  expect(w.pen![key].day).toBe(day) // 주간 평가 날짜는 그대로
  // 바뀐 것이 없으면 다시 불러도 그대로다
  const same = structuredClone(w.pen); patchPen(w); expect(w.pen).toEqual(same)
})

test('부상 복귀: 클로저는 다쳐 빠졌다가 돌아오면 추격조부터 등판할 때마다 한 단계씩 올라 원래 자리를 되찾는다', () => {
  const w = newWorld(1); w.phase = 'season'; w.dayIndex = 3
  refreshPen(w)
  const key = mlb(w), roles = () => w.pen![key].roles
  const closer = Object.keys(roles()).find(id => roles()[id] === 'closer')!, st = w.status[closer]
  st.injury = { name: 't', daysLeft: 10, spec: { name: 't', severity: 'minor', minDays: 5, maxDays: 15 } }
  patchPen(w)
  const interim = Object.keys(roles()).find(id => roles()[id] === 'closer')!
  expect(roles()[closer]).toBeUndefined(); expect(interim).not.toBe(closer); expect(w.pen![key].away?.[closer]).toBe('closer')
  st.injury = null; patchPen(w) // 돌아왔다
  expect(roles()[closer]).toBe('chase'); expect(roles()[interim]).toBe('closer')
  const seen: string[] = []
  for (let d = 10; d < 16; d++) { st.lastPitchDay = d; patchPen(w); seen.push(roles()[closer]) }
  expect(seen).toEqual(['chase', 'middle', 'middle', 'setup', 'setup', 'closer'])
  expect(roles()[interim]).toBe('setup') // 대신 맡던 투수는 비운 자리로
  expect(Object.values(roles()).filter(r => r === 'closer')).toHaveLength(1)
  expect(w.pen![key].ramp).toBeUndefined()
  expect(PEN.days).toBe(14)
})

test('부상 복귀: 복귀 등판 결과가 나쁘면 올라가지 않고 감을 더 잡는다', () => {
  const w = newWorld(1); w.phase = 'season'; w.dayIndex = 3
  refreshPen(w)
  const key = mlb(w), roles = () => w.pen![key].roles
  const closer = Object.keys(roles()).find(id => roles()[id] === 'closer')!, st = w.status[closer]
  st.injury = { name: 't', daysLeft: 10, spec: { name: 't', severity: 'minor', minDays: 5, maxDays: 15 } }
  patchPen(w); st.injury = null; patchPen(w)
  const s = (w.stats[closer] ??= emptyStat())
  /** 등판 하나: 잡은 아웃과 자책점 */
  const outing = (d: number, outs: number, er: number) => { s.pitch.outs += outs; s.pitch.r += er; st.lastPitchDay = d; patchPen(w); return roles()[closer] }
  expect([outing(10, 3, 0), outing(11, 3, 0)]).toEqual(['chase', 'middle']) // 좋은 등판 두 번에 한 단계
  expect(outing(12, 3, 1)).toBe('middle') // 1자책이지만 1이닝을 막았다: 그대로
  expect(outing(13, 1, 3)).toBe('chase') // 무너졌다: 한 단계 뒤로
  expect([outing(14, 3, 0), outing(15, 3, 0)]).toEqual(['chase', 'middle'])
  expect(w.pen![key].ramp?.[closer]?.goal).toBe('closer') // 아직 올라가는 중
})
