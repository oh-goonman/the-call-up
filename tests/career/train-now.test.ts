import { chooseTraining, currentItem, openDay, resolveItem, runDay } from '../../src/career/agenda'
import { fastAgenda } from '../../src/career/agenda'
import { ruleDecisions } from '../../src/career/decisions'
import { newWorld } from './fixtures'

const toTraining = async () => {
  const w = newWorld(1)
  await openDay(w, ruleDecisions)
  while (currentItem(w)!.kind !== 'training') resolveItem(w, currentItem(w)!.id, 'ok')
  return w
}
const me = (w: ReturnType<typeof newWorld>) => w.status[w.me.playerId]
const total = (w: ReturnType<typeof newWorld>) => Object.values(me(w).exp).reduce((s, v) => s + v!, 0) + Object.values(me(w).prog ?? {}).reduce((s, v) => s + v!, 0)

test('훈련을 고르는 즉시 피로가 쌓이고, 하루를 진행할 때 두 번 쌓이지 않는다', async () => {
  const w = await toTraining(), before = me(w).fatigue
  await chooseTraining(w, { kind: 'batting' })
  const after = me(w).fatigue, exp = total(w)
  expect(after).toBeGreaterThan(before)
  const twin = JSON.parse(JSON.stringify(w)) as typeof w
  delete twin.agenda!.trained // 적용하지 않은 것처럼 진행하면 한 번 더 쌓인다
  await runDay(w, ruleDecisions); await runDay(twin, ruleDecisions)
  expect(total(twin)).toBeGreaterThan(total(w))
  expect(total(w)).toBeGreaterThanOrEqual(exp)
})

test('훈련을 고른 뒤 빠르게 넘겨도 그날 훈련은 한 번만 적용된다', async () => {
  const w = await toTraining()
  await chooseTraining(w, { kind: 'batting' })
  const twin = JSON.parse(JSON.stringify(w)) as typeof w
  delete twin.agenda!.trained
  await fastAgenda(w, 'nextGame', ruleDecisions); await fastAgenda(twin, 'nextGame', ruleDecisions)
  expect(me(w).fatigue).toBeLessThanOrEqual(me(twin).fatigue)
  expect(total(w)).toBeLessThan(total(twin) + 1e-9)
})
