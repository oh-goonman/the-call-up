import { AGENDAS, holdMeetings, rule, type TeamState } from '../../src/career/meeting'
import { clubKey } from '../../src/career/world'
import { TEAMS } from '../../src/data/teams'
import { newWorld } from './fixtures'

const base: TeamState = { expect: 0.5, pct: 0.5, pyth: 0.5, recent: 0.5, runRank: 15, raRank: 15, batZ: 0, armZ: 0, weakPos: { pos: 'SS', gap: -1 },
  coreAge: 28, young: 6, farm: 25, fatigue: 4, hurt: 0.03, payRatio: 0.9, room: 1000, style: 'data', games: 60 }
const on = (s: Partial<TeamState>) => rule({ ...base, ...s })

test('평범한 팀은 13개 안건이 모두 판정되고 대부분 해당 없음이다', () => {
  const r = on({})
  expect(Object.keys(r).sort()).toEqual([...AGENDAS].sort())
  for (const id of ['slump', 'hot', 'balance', 'boost', 'tactics', 'develop', 'fatigue', 'injury', 'finance', 'winNow', 'rebuild'] as const) expect(r[id].state).toBe('none')
  expect(r.goal.policy).toBe('playoff')
})
test('부진과 호조는 동시에 켜지지 않고 원인으로 결정자가 정해진다', () => {
  for (const recent of [0.1, 0.3, 0.5, 0.7, 0.9]) expect(on({ recent }).slump.state === 'none' || on({ recent }).hot.state === 'none').toBe(true)
  expect(on({ recent: 0.3, expect: 0.45 }).slump).toMatchObject({ arg: 'roster', by: 'front' })
  expect(on({ recent: 0.3, fatigue: 12 }).slump).toMatchObject({ arg: 'condition', by: 'manager+coach+medical' })
  expect(on({ recent: 0.3 }).slump).toMatchObject({ arg: 'tactics', by: 'manager' })
  expect(on({ recent: 0.8, pct: 0.62, pyth: 0.53 }).hot).toMatchObject({ arg: 'luck', by: 'front' })
  expect(on({ recent: 0.8, pct: 0.58, pyth: 0.58 }).hot).toMatchObject({ arg: 'skill', by: 'manager' })
})
test('윈나우와 리빌딩은 한쪽만 켜진다', () => {
  expect(on({ style: 'winNow', expect: 0.57 }).winNow.state).toBe('on'); expect(on({ style: 'winNow', expect: 0.57 }).rebuild.state).toBe('none')
  expect(on({ style: 'rebuild', expect: 0.43, pct: 0.4 }).rebuild.state).toBe('on'); expect(on({ style: 'rebuild', expect: 0.43, pct: 0.4 }).winNow.state).toBe('none')
})
test('투타 불균형·전력 보강·재정·체력 판정', () => {
  expect(on({ runRank: 25, raRank: 5, batZ: -1 }).balance).toMatchObject({ arg: 'bats', by: 'front' })
  expect(on({ runRank: 5, raRank: 20, armZ: 0.2 }).balance).toMatchObject({ arg: 'arms', by: 'manager' })
  expect(on({ weakPos: { pos: 'C', gap: -8 } }).boost).toMatchObject({ state: 'need', arg: 'C' })
  expect(on({ weakPos: { pos: 'C', gap: -8 }, room: -1 }).boost.state).toBe('none')
  expect(on({ payRatio: 1.05 }).finance.policy).toBe('tighten'); expect(on({ payRatio: 0.7 }).finance.policy).toBe('expand')
  expect(on({ fatigue: 10 }).fatigue.by).toBe('manager+coach+medical')
  // 부상 관리: 부상자 비율로만 켜지고 메디컬이 정한다(체력 관리는 피로로만 켜진다)
  expect(on({ hurt: 0.1 }).injury).toMatchObject({ state: 'on', by: 'medical+manager', policy: 'rehabFirst' }); expect(on({ hurt: 0.1 }).fatigue.state).toBe('none')
  expect(on({ hurt: 0.2 }).injury.state).toBe('severe'); expect(on({ hurt: 0.05 }).injury.state).toBe('none')
  expect(on({ fatigue: 10 }).injury.state).toBe('none')
})
test('월간 회의는 30개 구단의 방침을 남기고 다음 달에는 지난 회의 이후만 잰다', () => {
  const w = newWorld(1)
  for (const t of TEAMS) w.standings[clubKey(t.id, 'MLB')] = { w: 20, l: 20, rs: 180, ra: 180 }
  holdMeetings(w)
  expect(Object.keys(w.policy!)).toHaveLength(30)
  const k = clubKey(w.me.teamId, 'MLB'); w.standings[k] = { w: 20 + 3, l: 20 + 17, rs: 200, ra: 260 }
  holdMeetings(w)
  expect(w.policy![w.me.teamId].snap).toMatchObject({ w: 23, l: 37 })
  expect(w.policy![w.me.teamId].rulings.slump.state).not.toBe('none')
})
test('경기 전에는 회의가 없다', () => { const w = newWorld(1); holdMeetings(w); expect(w.policy).toEqual({}) })

import { minutesOf } from '../../src/career/minutes'
import { unreadTabs } from '../../src/ui/format'
test('회의록은 13개 안건을 모두 심의해 결정자·주제·구간을 남기고, 해당 없는 안건은 지금 방침을 이어 가는 까닭을 남긴다', () => {
  const r = rule({ ...base, recent: 0.3, expect: 0.45, runRank: 25, raRank: 5, batZ: -1, payRatio: 1.1 })
  const m = minutesOf(r), text = [...m.lines, ...m.groups.flatMap(g => [g.head, ...g.lines])].join('\n')
  expect(m.groups).toHaveLength(13)
  expect(m.groups.map(g => g.head)).toEqual(expect.arrayContaining(['시즌 목표', '팀 전체 부진', '투타 불균형', '재정 조정']))
  const hot = m.groups.find(g => g.head === '팀 전체 호조 (현 방침 유지)')!
  expect(hot.lines[0]).toBe('결정: 감독 — 부진 안건에서 함께 다룹니다'); expect(hot.lines[1]).toBe('분석팀 자료 · 최근 흐름: 기대보다 나쁨')
  expect(hot.lines.filter(l => /^(감독|코치|메디컬|프런트|분석팀) · /.test(l))).toHaveLength(5)
  expect(m.changed).toBe(m.groups.filter(g => !g.head.endsWith('(현 방침 유지)')).length - 1) // 시즌 목표는 세지 않는다
  for (const g of m.groups) expect(g.lines[0]).not.toMatch(/현 상태를 유지합니다$/) // 해당 없는 까닭이 모두 문구로 있다
  const slump = m.groups.find(g => g.head === '팀 전체 부진')!
  expect(slump.lines[0]).toBe('결정: 프런트 — 전력 보강을 검토합니다')
  expect(slump.lines.filter(l => l.endsWith('(결정)'))).toEqual(['프런트 · 전력 보강 검토 (결정)'])
  expect(slump.lines.some(l => l.startsWith('메디컬 · '))).toBe(true)   // 5자: 감독·코치·메디컬·프런트·분석팀이 모두 한 줄씩
  expect(slump.lines.filter(l => /^(감독|코치|메디컬|프런트|분석팀) · /.test(l))).toHaveLength(5)
  expect(text).not.toMatch(/\d{2,}/)   // 수치(점수·금액)는 남기지 않는다
})
test('내 구단 회의록만 소식함 구단 탭에 올라간다', () => {
  const w = newWorld(1)
  for (const t of TEAMS) w.standings[clubKey(t.id, 'MLB')] = { w: 20, l: 20, rs: 180, ra: 180 }
  holdMeetings(w)
  expect(w.news.filter(n => n.kind === 'club')).toHaveLength(1)
  expect(unreadTabs(w).club).toBe(1)
  const n = w.news.find(n => n.kind === 'club')!
  expect(n.title).toMatch(/^\d{4}년 \d{2}월자 구단수뇌부 회의 결과$/)
  expect(n.open).toBe(true); expect(n.groups).toHaveLength(13); expect(n.lines![0]).toMatch(/^13개 안건을 심의했고/) // 소식함에서 접지 않고 모두 보인다
})

import { policyMerit, policyShift, POLICY_CAP } from '../../src/career/policy-effect'
import { previewAsk } from '../../src/career/requests'
const setPolicy = (w: ReturnType<typeof newWorld>, patch: Partial<TeamState>) => {
  w.policy = { [w.me.teamId]: { year: w.year, day: 0, snap: { w: 0, l: 0, rs: 0, ra: 0 }, rulings: rule({ ...base, ...patch }) } }
}
test('방침은 요청 수락 확률을 약하게만 바꾸고 합쳐서 ±3%p를 넘지 않는다', () => {
  const w = newWorld(1); w.players[w.me.playerId].age = 22
  expect(policyShift(w, 'mgr.start', 'more').shift).toBe(0)   // 방침이 없으면 영향 없음
  setPolicy(w, { coreAge: 31, farm: 30, expect: 0.45, pct: 0.42, fatigue: 12 })   // 세대교체·리빌딩·체력 관리가 겹친다
  const a = policyShift(w, 'mgr.start', 'more')
  expect(Math.abs(a.shift)).toBeLessThanOrEqual(POLICY_CAP); expect(a.text).toBeTruthy()
  expect(policyShift(w, 'mgr.rest', 'less').shift).toBeGreaterThan(0)
  expect(policyShift(w, 'med.rush', 'more').shift).toBe(0)
})
test('윈나우 방침은 젊은 선수에게 불리하고 베테랑에게 유리하다', () => {
  const w = newWorld(1); setPolicy(w, { style: 'winNow', expect: 0.58, pct: 0.6 })
  w.players[w.me.playerId].age = 23; expect(policyShift(w, 'mgr.start', 'more').shift).toBeLessThan(0)
  w.players[w.me.playerId].age = 33; expect(policyShift(w, 'mgr.start', 'more').shift).toBeGreaterThan(0)
  expect(policyMerit(w, 33, w.me.teamId)).toBeGreaterThan(0); expect(policyMerit(w, 33, 'XXX')).toBe(0)
})
test('요청 확률 미리보기에 방침 설명이 붙는다', () => {
  const w = newWorld(1); w.players[w.me.playerId].age = 22
  setPolicy(w, { coreAge: 31, farm: 30 })
  const p = previewAsk(w, 'mgr.start'), none = previewAsk(newWorld(1), 'mgr.start')
  expect(p.p).toBeGreaterThanOrEqual(none.p)
})

import { AI_EFFECT, activePolicy, boostMargin, financeFactor, shiftLean } from '../../src/career/policy-ai'
import { nextStyle, type ShiftMetrics } from '../../src/career/front-shift'
import { createRng } from '../../src/sim/rng'
test('AI 구단에도 방침이 작게 작용한다: 예산·영입 마진·성향 전환', () => {
  const w = newWorld(1), other = TEAMS.find(t => t.id !== w.me.teamId)!.id
  expect(financeFactor(w, other)).toBe(1); expect(boostMargin(w, other, 'C')).toBe(0); expect(shiftLean(w, other)).toBeNull()
  const pol = (patch: Partial<TeamState>) => { w.policy = { [other]: { year: w.year, day: 0, snap: { w: 0, l: 0, rs: 0, ra: 0 }, rulings: rule({ ...base, ...patch }) } } }
  pol({ payRatio: 1.1, weakPos: { pos: 'C', gap: -8 }, style: 'winNow', expect: 0.58, pct: 0.6 })
  expect(financeFactor(w, other)).toBe(0.97); expect(boostMargin(w, other, 'C')).toBeLessThan(0); expect(boostMargin(w, other, 'SS')).toBe(0); expect(shiftLean(w, other)).toBe('winNow')
  w.year++; expect(activePolicy(w, other)).toBeUndefined()   // 지난 시즌의 방침은 이어지지 않는다
  w.year--
  AI_EFFECT.on = false
  try { expect(financeFactor(w, other)).toBe(1); expect(boostMargin(w, other, 'C')).toBe(0); expect(shiftLean(w, other)).toBeNull() } finally { AI_EFFECT.on = true }
})
test('윈나우 쪽으로 기운 방침은 성향이 윈나우로 바뀔 확률을 높인다', () => {
  const m: ShiftMetrics = { coreAge: 27, expect: 0.5, pct: 0.5, playoff: false, payRatio: 0.9, payDrop: 0, young: 3, farm: 5, reliance: 0.2, lows: 0, misses: 0, tenure: 5 }
  const count = (lean: 'winNow' | null) => { let n = 0; for (let i = 0; i < 4000; i++) if (nextStyle('develop', m, 'mid', createRng(i), lean) === 'winNow') n++; return n }
  expect(count('winNow')).toBeGreaterThan(count(null) * 1.5)
})

test('겨울 회의는 지난 시즌 전체 승률로 부진·호조를 보고, 방침은 다음 시즌 첫 월간 회의까지 이어진다', () => {
  const w = newWorld(1)
  for (const t of TEAMS) w.standings[clubKey(t.id, 'MLB')] = { w: 60, l: 100, rs: 600, ra: 760 }
  holdMeetings(w, 'winter')
  const p = w.policy![w.me.teamId]
  expect(p.winter).toBe(true); expect(p.rulings.slump.state).not.toBe('none')   // 시즌 승률 .375는 기대(.5 안팎)에 한참 못 미친다
  expect(w.news.filter(n => n.kind === 'club').at(-1)!.title).toBe(`${w.year}년 비시즌 구단수뇌부 회의 결과`)
  expect(activePolicy(w, w.me.teamId)).toBeDefined()
  w.year++; expect(activePolicy(w, w.me.teamId)).toBeDefined()   // 다음 시즌 첫 달까지
  w.year++; expect(activePolicy(w, w.me.teamId)).toBeUndefined()
  w.year -= 2; holdMeetings(w)                                   // 월간 회의가 열리면 월간 방침이 대신한다
  expect(w.policy![w.me.teamId].winter).toBeUndefined()
})
