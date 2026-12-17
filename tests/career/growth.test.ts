import { LEVELS } from '../../src/data/teams'
import { addRookie, ageDrift, aiRetires, forceRetire, growPlayer, growWorld, TRAIN_EXP_PER_POINT } from '../../src/career/growth'
import { createRng, type Rng } from '../../src/sim/rng'
import { generatePlayer } from '../../src/career/generate'
import { clubKey, worldRng } from '../../src/career/world'
import { newWorld, pitcherInput, clubPitchers } from './fixtures'

const fixed = (x: number): Rng => ({ next: () => x, getState: () => 0 })

test('ageDrift: 어릴수록 크고 나이 들수록 음수, 30세 이상 speed는 더 빨리 감소', () => {
  expect([18, 21, 22, 24, 25, 27, 28, 30, 31, 33, 34, 40].map(a => ageDrift(a, 'contact'))).toEqual([2, 2, 1.2, 1.2, 0.4, 0.4, -0.2, -0.2, -0.7, -0.7, -1.5, -1.5])
  expect(ageDrift(29, 'speed')).toBe(-0.2)
  expect(ageDrift(30, 'speed')).toBeCloseTo(-0.3); expect(ageDrift(31, 'stamina')).toBeCloseTo(-1.05); expect(ageDrift(36, 'velocity')).toBeCloseTo(-2.25)
  expect(ageDrift(36, 'power')).toBe(-1.5)
  expect(ageDrift(20, 'speed')).toBe(2)
})
test('젊을 때 훈련 경험치 300 → 능력치 +1(노이즈 평균), 모든 능력치 20~80', () => {
  const w = newWorld(1)
  const p = w.players[w.me.playerId], st = w.status[w.me.playerId]
  p.age = 24
  const r = createRng(5)
  const mean = (exp: number) => {
    let s = 0
    for (let i = 0; i < 4000; i++) { p.bat.contact = 50; st.exp = { contact: exp }; growPlayer(r, w, p.id); s += p.bat.contact - 50; expect(st.exp).toEqual({}) }
    return s / 4000
  }
  expect(mean(TRAIN_EXP_PER_POINT) - mean(0)).toBeCloseTo(1, 0)
  expect(mean(0)).toBeCloseTo(1.2, 0)
})
test('극단 입력(능력치 80·20, 나이 50·16)에서도 범위 안', () => {
  const w = newWorld(1, pitcherInput)
  const p = w.players[w.me.playerId], st = w.status[w.me.playerId]
  const r = createRng(6)
  for (const [v, age] of [[80, 16], [20, 50], [80, 50], [20, 16]] as const) for (let i = 0; i < 300; i++) {
    for (const k of Object.keys(p.bat)) (p.bat as Record<string, number>)[k] = v
    for (const k of Object.keys(p.pitch!)) (p.pitch as Record<string, number>)[k] = v
    p.age = age; st.exp = { contact: 5000, stuff: -5000 }
    growPlayer(r, w, p.id)
    for (const x of [...Object.values(p.bat), ...Object.values(p.pitch!)]) { expect(x).toBeGreaterThanOrEqual(20); expect(x).toBeLessThanOrEqual(80); expect(Number.isInteger(x)).toBe(true) }
  }
})
test('forceRetire/aiRetires 경계', () => {
  const base = generatePlayer(createRng(1), { level: 'MLB', position: '1B' })
  const mk = (age: number, v: number) => ({ ...base, age, bat: { contact: v, power: v, eye: v, speed: v, fielding: v, arm: v } })
  expect(forceRetire(mk(41, 60))).toBe(false); expect(forceRetire(mk(42, 99))).toBe(true)
  expect(forceRetire(mk(34, 27))).toBe(true); expect(forceRetire(mk(34, 29))).toBe(false); expect(forceRetire(mk(33, 1))).toBe(false)
  expect(aiRetires(fixed(0), mk(34, 40))).toBe(false)          // 34세까지는 확률 0
  expect(aiRetires(fixed(0.999), mk(42, 99))).toBe(true)       // 42세 이상은 반드시
  expect(aiRetires(fixed(0.09), mk(35, 40))).toBe(true)        // 35세·평균 이상: 확률 0.1
  expect(aiRetires(fixed(0.11), mk(35, 40))).toBe(false)
  expect(aiRetires(fixed(0.94), mk(41, 1))).toBe(true)     // 확률은 0.95 이하
  expect(aiRetires(fixed(0.96), mk(41, 1))).toBe(false)
})
test('growWorld: 나이 +1, 은퇴자 수만큼 신인 보충, 내 선수는 제거되지 않는다', () => {
  const w = newWorld(1)
  const me = w.players[w.me.playerId]; me.age = 49
  const ids = Object.keys(w.players)
  const old = ids.filter(id => id !== me.id).slice(0, 40)
  for (const id of old) w.players[id].age = 45
  const ages = Object.fromEntries(ids.map(id => [id, w.players[id].age]))
  const { retired } = growWorld(w)
  expect(retired.length).toBeGreaterThanOrEqual(40)
  expect(retired).not.toContain(me.id)
  expect(w.players[me.id]).toBeDefined(); expect(me.age).toBe(50)
  expect(Object.keys(w.players)).toHaveLength(ids.length)
  for (const id of ids) if (!retired.includes(id)) expect(w.players[id].age).toBe(ages[id] + 1)
  for (const id of retired) { expect(w.players[id]).toBeUndefined(); expect(w.status[id]).toBeUndefined() }
  const all = Object.values(w.clubs).flat()
  expect(new Set(all).size).toBe(all.length); expect(all.sort()).toEqual(Object.keys(w.players).sort())
  const rookies = all.filter(id => !ids.includes(id))
  expect(rookies).toHaveLength(retired.length)
  for (const id of rookies) { expect(w.players[id].age).toBeGreaterThanOrEqual(18); expect(w.players[id].age).toBeLessThanOrEqual(21); expect(w.status[id].fatigue).toBe(0) }
  // 투수 13명·야수 13명 구성이 구단 단위로 유지된다(ROK 클럽이 임시로 커질 수 있다)
  for (const team of new Set(Object.keys(w.clubs).map(k => k.split(':')[0]))) {
    const club = Object.keys(w.clubs).filter(k => k.startsWith(team + ':')).flatMap(k => w.clubs[k])
    expect(club.filter(id => w.players[id].position === 'P')).toHaveLength(LEVELS.reduce((n, l) => n + clubPitchers(l), 0))
  }
  expect(w.clubs[clubKey(w.me.teamId, w.me.level)]).toContain(me.id)
})
test('빈자리를 메우는 신인은 기존 선수와 이름이 겹치지 않는다', () => {
  const w = newWorld(7), rng = worldRng(w)
  for (let i = 0; i < 2000; i++) addRookie(w, rng, w.me.teamId, 'SS')
  const names = Object.values(w.players).map(p => p.name)
  expect(names.length - new Set(names).size).toBe(0)
})
