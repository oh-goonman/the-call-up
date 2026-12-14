import { advanceWeek, stepDay } from '../../src/career/career'
import { ruleDecisions } from '../../src/career/decisions'
import { growWeek, growWorld } from '../../src/career/growth'
import { GROWTH_WEEKS } from '../../src/career/rules'
import { ratingRows } from '../../src/ui/format'
import { newWorld } from './fixtures'

const ratings = (w: ReturnType<typeof newWorld>) => JSON.stringify(Object.values(w.players).map(p => [p.bat, p.pitch]))
const progressed = (w: ReturnType<typeof newWorld>) => Object.values(w.status).filter(s => Object.keys(s.prog ?? {}).length).length

test('훈련한 만큼은 그 주에 능력치가 된다', () => {
  const w = newWorld(1), p = w.players[w.me.playerId], st = w.status[p.id]
  p.age = 22; p.bat.contact = 40; st.exp = { contact: 3000 }
  growWeek(w)
  expect(p.bat.contact).toBeGreaterThanOrEqual(49)
  expect(st.exp).toEqual({})
})
test('한 해치 주를 돌리면 나이 효과가 지금까지의 한 해치와 같다. 나이는 그대로', () => {
  const w = newWorld(2)
  const young = Object.values(w.players).filter(p => p.age <= 21 && p.bat.contact < 80)
  const before = young.map(p => ({ c: p.bat.contact, age: p.age }))
  for (let i = 0; i < GROWTH_WEEKS; i++) { w.dayIndex += 7; growWeek(w) }
  const mean = young.reduce((s, p, i) => s + p.bat.contact - before[i].c, 0) / young.length
  expect(mean).toBeGreaterThan(1.6); expect(mean).toBeLessThan(2.4)
  expect(young.map(p => p.age)).toEqual(before.map(b => b.age))
})
test('growWorld는 나이만 먹고 능력치는 바꾸지 않는다', () => {
  const w = newWorld(3), p = w.players[w.me.playerId], age = p.age, bat = { ...p.bat }
  growWorld(w)
  expect(p.bat).toEqual(bat); expect(p.age).toBe(age + 1)
})
test('시즌은 7일마다, 비시즌은 매주 모든 선수에게 쌓인다', async () => {
  const w = newWorld(4)
  for (let i = 0; i < 6; i++) await stepDay(w, { kind: 'rest' }, ruleDecisions, { fast: true })
  expect(progressed(w)).toBe(0)
  await stepDay(w, { kind: 'rest' }, ruleDecisions, { fast: true })
  expect(progressed(w)).toBeGreaterThan(Object.keys(w.players).length * 0.9)

  w.phase = 'offseason'; w.offseasonWeek = 2; w.aflDone = w.year
  const before = ratings(w) + JSON.stringify(w.status[w.me.playerId].prog)
  await advanceWeek(w, ruleDecisions)
  expect(ratings(w) + JSON.stringify(w.status[w.me.playerId].prog)).not.toBe(before)
})
test('능력치 표에 다음 1점까지의 진행도가 붙는다', () => {
  const w = newWorld(5), st = w.status[w.me.playerId]
  st.prog = { contact: 0.6, power: -0.25 }
  expect(ratingRows(w).slice(0, 3).map(r => r[4])).toEqual(['▲ 60%', '▼ 25%', '-'])
})
